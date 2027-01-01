import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DictationController, MAX_RECORDING_MS } from '../src/controller';
import { AppError } from '../src/errors';
import type { ModelProgress, RecorderOptions, SpeechEngine } from '../src/ports';
import type { AsrEvent, Word } from '../src/transcript';

const word = (text: string): Word => ({ text, start: 0, end: 1, join: false });
const commit = (text: string): AsrEvent => ({ type: 'commit', words: text.split(' ').map(word) });

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup({ cached = true, autoCopy = true } = {}) {
  let emit: (events: readonly AsrEvent[]) => void = () => {};
  let fail: (error: AppError) => void = () => {};
  let options!: RecorderOptions;
  let finalEvents: AsrEvent[] = [];
  const recording = { sampleRate: 48_000, stop: vi.fn(async () => {}), cancel: vi.fn() };
  const engine = {
    isModelCached: vi.fn(async () => cached),
    loadModel: vi.fn(async (_onProgress: (progress: ModelProgress) => void) => {}),
    clearModel: vi.fn(async () => {}),
    startSession: vi.fn((_rate: number, onEvents: typeof emit) => void (emit = onEvents)),
    pushAudio: vi.fn(),
    finishSession: vi.fn(async () => emit(finalEvents)),
    cancelSession: vi.fn(),
    onFailure: (listener: typeof fail) => void (fail = listener),
    dispose: vi.fn(),
  } satisfies SpeechEngine;
  const recorder = {
    start: vi.fn(async (value: RecorderOptions) => {
      options = value;
      return recording;
    }),
  };
  const clipboard = { writeText: vi.fn(async (_text: string) => {}) };
  const controller = new DictationController({
    engine,
    recorder,
    clipboard,
    preferences: () => ({ autoCopy, deviceId: null }),
  });
  return {
    controller,
    engine,
    recorder,
    recording,
    clipboard,
    phase: () => controller.getSnapshot().state.phase,
    emit: (...events: AsrEvent[]) => emit(events),
    crash: () => fail(new AppError('engine-crashed')),
    options: () => options,
    finishWith: (...events: AsrEvent[]) => void (finalEvents = events),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('model', () => {
  it('loads a cached model at start, but never downloads unasked', async () => {
    const cached = setup();
    await cached.controller.initialize();
    expect(cached.phase()).toBe('ready');
    const missing = setup({ cached: false });
    await missing.controller.initialize();
    expect(missing.phase()).toBe('model-missing');
    expect(missing.engine.loadModel).not.toHaveBeenCalled();
  });

  it('reports download progress and can retry after a failure', async () => {
    const t = setup({ cached: false });
    await t.controller.initialize();
    const phases: string[] = [];
    t.controller.subscribe(() => phases.push(t.phase()));
    t.engine.loadModel.mockImplementationOnce(async (onProgress) => {
      onProgress({ stage: 'downloading', loadedBytes: 5, totalBytes: 10 });
      expect(t.controller.getSnapshot().progress).toEqual({ loadedBytes: 5, totalBytes: 10 });
      throw new AppError('model-download-failed');
    });
    await t.controller.loadModel();
    expect(t.phase()).toBe('error');
    expect(t.controller.getSnapshot().progress).toBeNull();
    t.engine.loadModel.mockImplementationOnce(async (onProgress) => {
      onProgress({ stage: 'downloading', loadedBytes: 10, totalBytes: 10 });
      onProgress({ stage: 'loading' });
    });
    await t.controller.loadModel();
    expect(t.phase()).toBe('ready');
    expect(phases).toContain('downloading-model');
  });

  it('does not start recording without a model', async () => {
    const t = setup({ cached: false });
    await t.controller.initialize();
    await t.controller.toggle();
    expect(t.recorder.start).not.toHaveBeenCalled();
  });

  it('clears the model only while idle', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.start();
    await t.controller.clearModel();
    expect(t.engine.clearModel).not.toHaveBeenCalled();
    t.controller.cancel();
    await t.controller.clearModel();
    expect(t.phase()).toBe('model-missing');
  });
});

describe('changing languages', () => {
  it('loads the models again, but never during a recording', async () => {
    const t = setup();
    await t.controller.initialize();
    expect(await t.controller.reloadModel()).toBe(true);
    expect(t.engine.loadModel).toHaveBeenCalledTimes(2);
    await t.controller.start();
    expect(t.controller.canReloadModel).toBe(false);
    expect(await t.controller.reloadModel()).toBe(false);
    expect(t.phase()).toBe('recording');
  });

  it('reports a failed download and can go back', async () => {
    const t = setup();
    await t.controller.initialize();
    t.engine.loadModel.mockRejectedValueOnce(new AppError('model-download-failed'));
    expect(await t.controller.reloadModel()).toBe(false);
    expect(t.phase()).toBe('error');
    expect(await t.controller.reloadModel()).toBe(true);
    expect(t.phase()).toBe('ready');
  });

  it('downloads nothing before the first setup', async () => {
    const t = setup({ cached: false });
    await t.controller.initialize();
    expect(await t.controller.reloadModel()).toBe(true);
    expect(t.engine.loadModel).not.toHaveBeenCalled();
  });
});

describe('dictation', () => {
  it('records, finalizes and copies only the final text', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.toggle();
    expect(t.phase()).toBe('recording');
    t.options().onSamples(new Float32Array(3));
    expect(t.engine.pushAudio).toHaveBeenCalledOnce();
    t.emit({ type: 'partial', open: [word('helo')], tail: [word('wor')] });
    t.finishWith(commit('Hello world.'), { type: 'partial', open: [], tail: [] });
    await t.controller.toggle();
    expect(t.phase()).toBe('copied');
    expect(t.clipboard.writeText.mock.calls).toEqual([['Hello world.']]);
    expect(t.controller.getSnapshot().finalText).toBe('Hello world.');
  });

  it('ignores a second start and a second stop', async () => {
    const t = setup();
    await t.controller.initialize();
    await Promise.all([t.controller.start(), t.controller.start()]);
    expect(t.recorder.start).toHaveBeenCalledOnce();
    t.finishWith(commit('Once.'));
    await Promise.all([t.controller.stop(), t.controller.stop()]);
    expect(t.engine.finishSession).toHaveBeenCalledOnce();
    expect(t.clipboard.writeText).toHaveBeenCalledOnce();
  });

  it('leaves the clipboard alone when nothing was said', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.start();
    await t.controller.stop();
    expect(t.clipboard.writeText).not.toHaveBeenCalled();
    expect(t.phase()).toBe('ready');
    expect(t.controller.getSnapshot().notice).toBe('no-speech');
  });

  it('respects disabled auto-copy and still copies on request', async () => {
    const t = setup({ autoCopy: false });
    await t.controller.initialize();
    await t.controller.start();
    t.finishWith(commit('Manual.'));
    await t.controller.stop();
    expect(t.phase()).toBe('ready');
    expect(t.clipboard.writeText).not.toHaveBeenCalled();
    await t.controller.copy();
    expect(t.phase()).toBe('copied');
  });

  it('keeps the transcript when the clipboard is denied', async () => {
    const t = setup();
    t.clipboard.writeText.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    await t.controller.initialize();
    await t.controller.start();
    t.finishWith(commit('Keep me.'));
    await t.controller.stop();
    expect(t.phase()).toBe('clipboard-fallback');
    expect(t.controller.getSnapshot().finalText).toBe('Keep me.');
    await t.controller.copy();
    expect(t.phase()).toBe('copied');
  });

  it('discards everything on cancel', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.start();
    t.emit(commit('Secret.'));
    t.controller.cancel();
    t.emit(commit('Late.'));
    expect(t.recording.cancel).toHaveBeenCalled();
    expect(t.engine.cancelSession).toHaveBeenCalled();
    expect(t.phase()).toBe('ready');
    expect(t.controller.getSnapshot().transcript.committed).toEqual([]);
    expect(t.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('does not copy an old transcript after a new session started', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.start();
    const finish = deferred();
    t.engine.finishSession.mockImplementationOnce(() => finish.promise);
    t.emit(commit('Old.'));
    const stopping = t.controller.stop();
    t.controller.cancel();
    await t.controller.start();
    finish.resolve();
    await stopping;
    expect(t.clipboard.writeText).not.toHaveBeenCalled();
    expect(t.phase()).toBe('recording');
  });

  it('releases a microphone that opens after the user cancelled', async () => {
    const t = setup();
    await t.controller.initialize();
    const opening = deferred<typeof t.recording>();
    t.recorder.start.mockImplementationOnce(() => opening.promise);
    const starting = t.controller.start();
    expect(t.phase()).toBe('requesting-microphone');
    await t.controller.toggle();
    opening.resolve(t.recording);
    await starting;
    expect(t.recording.cancel).toHaveBeenCalledOnce();
    expect(t.engine.startSession).not.toHaveBeenCalled();
    expect(t.phase()).toBe('ready');
  });

  it('recovers from a denied microphone', async () => {
    const t = setup();
    await t.controller.initialize();
    t.recorder.start.mockRejectedValueOnce(new AppError('microphone-denied'));
    await t.controller.start();
    expect(t.controller.getSnapshot().state).toMatchObject({ phase: 'error', modelReady: true });
    await t.controller.start();
    expect(t.phase()).toBe('recording');
  });

  it('keeps what was said when the microphone disappears', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.start();
    t.finishWith(commit('So far.'));
    t.options().onLost();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.clipboard.writeText).toHaveBeenCalledWith('So far.');
    expect(t.controller.getSnapshot().notice).toBe('microphone-lost');
  });

  it('releases the microphone when the engine crashes and reloads the model on the next toggle', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.start();
    t.crash();
    expect(t.recording.cancel).toHaveBeenCalled();
    expect(t.controller.getSnapshot().state).toMatchObject({ phase: 'error', modelReady: false });
    await t.controller.toggle();
    expect(t.engine.loadModel).toHaveBeenCalledTimes(2);
    expect(t.phase()).toBe('ready');
  });

  it('ends a forgotten recording', async () => {
    const t = setup();
    await t.controller.initialize();
    await t.controller.start();
    t.finishWith(commit('Long.'));
    await vi.advanceTimersByTimeAsync(MAX_RECORDING_MS);
    expect(t.phase()).toBe('copied');
  });
});
