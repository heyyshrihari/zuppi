import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_TRANSCRIPT, reduceTranscript } from '@voice/core';
import { WorkerSpeechEngine } from '../src/client';
import { LanguageChoice } from '../src/language-choice';
import { type AsrResponse, parseEvents, parseRequest } from '../src/protocol';
import {
  LANGUAGES,
  type LanguageCode,
  MODEL_PACKS,
  downloadSize,
  filesFor,
  isLanguage,
  packsFor,
} from '../src/registry';
import { AsrService } from '../src/service';

const gzip = async (text: string) =>
  new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
const word = { text: 'Hi.', start: 0, end: 1, join: false };
const LOAD = { type: 'LOAD_MODEL', installed: ['en'], active: ['en'] };

/** Engines that repeat their name, so that a test sees which one was used. */
function setup({ broken = false } = {}) {
  const responses: AsrResponse[] = [];
  const createFake = (languages: string[]) => ({
    languages: () => (broken ? ['ru'] : languages),
    start: vi.fn(),
    push: vi.fn((_samples: Float32Array): unknown => []),
    finish: vi.fn((): unknown => [{ type: 'commit', words: [{ ...word, text: languages[0]! }] }]),
    cancel: vi.fn(),
  });
  const packs = Object.values(MODEL_PACKS);
  const engines = new Map<string, ReturnType<typeof createFake>>(
    packs.map(({ file, languages }) => [file.url, createFake([...languages])]),
  );
  const engine = engines.get(MODEL_PACKS['en-es-it-pt'].file.url)!;
  const hindi = engines.get(MODEL_PACKS['hi-mr-ur'].file.url)!;
  const detect = vi.fn((_samples: Float32Array, _candidates: string[]): unknown => null);
  const service = new AsrService({
    loader: {
      isCached: async () => false,
      load: async (files) => Promise.all(files.map((file) => gzip(file.url))),
      clear: async () => {},
    },
    createEngine: async (asr) => ({ engine: engines.get(new TextDecoder().decode(asr))!, version: 10 }),
    createDetector: async () => ({ detect }),
    post: (response) => responses.push(response),
  });
  const push = (seconds: number) =>
    service.handle({ type: 'AUDIO_CHUNK', sessionId: 1, samples: new Float32Array(16_000 * seconds) });
  const text = () =>
    responses
      .flatMap((response) => (response.type === 'EVENTS' ? response.events : []))
      .reduce(reduceTranscript, EMPTY_TRANSCRIPT);
  return {
    service,
    engine,
    hindi,
    detect,
    responses,
    push,
    text,
    types: () => responses.map((response) => response.type),
  };
}
const pushed = (engine: { push: { mock: { calls: [Float32Array][] } } }) =>
  engine.push.mock.calls.reduce((sum, [samples]) => sum + samples.length, 0) / 16_000;
const start = { type: 'START_SESSION', sessionId: 1, language: 'en', sampleRate: 16_000 };

describe('registry', () => {
  it('has a pack for every language, and only the files that are needed', () => {
    for (const { code, pack } of LANGUAGES) expect(MODEL_PACKS[pack].languages).toContain(code);
    expect(packsFor(['en', 'es', 'hi'])).toEqual(['en-es-it-pt', 'hi-mr-ur']);
    expect(filesFor(['en'])).toHaveLength(2);
    // Two packs, voice activity detection and language detection.
    expect(filesFor(['en', 'hi'])).toHaveLength(4);
    expect(downloadSize(['en'])).toBe(34_138_702);
    expect(isLanguage('ta')).toBe(false);
    expect(isLanguage('toString')).toBe(false);
  });
});

describe('protocol', () => {
  it.each([
    null,
    'x',
    {},
    { type: 'LOAD_MODEL', installed: ['../evil'], active: ['en'] },
    { type: 'LOAD_MODEL', installed: [], active: [] },
    { type: 'LOAD_MODEL', installed: ['en'], active: ['hi'] },
    { type: 'LOAD_MODEL', installed: ['en', 'en'], active: ['en'] },
    { type: 'START_SESSION', sessionId: 0, language: 'en', sampleRate: 48_000 },
    { type: 'START_SESSION', sessionId: 1, language: 'en', sampleRate: NaN },
    { type: 'AUDIO_CHUNK', sessionId: 1, samples: [1, 2] },
    { type: 'AUDIO_CHUNK', sessionId: 1, samples: new Float32Array(2 ** 20 + 1) },
  ])('rejects malformed request %#', (message) => expect(parseRequest(message)).toBeNull());

  it('rejects unknown engine output', () => {
    expect(() => parseEvents([{ type: 'new' }])).toThrow(TypeError);
    expect(() => parseEvents([{ type: 'commit', words: [{ text: 1 }] }])).toThrow(TypeError);
  });
});

describe('AsrService', () => {
  it('runs a session from load to final events', async () => {
    const t = setup();
    await t.service.handle(LOAD);
    await t.service.handle(start);
    await t.service.handle({ type: 'AUDIO_CHUNK', sessionId: 1, samples: new Float32Array(5) });
    await t.service.handle({ type: 'FINISH_SESSION', sessionId: 1 });
    expect(t.types()).toEqual(['MODEL_LOADING', 'MODEL_READY', 'EVENTS', 'SESSION_FINISHED']);
  });

  it('resamples to 16 kHz without losing the end', async () => {
    const t = setup();
    await t.service.handle(LOAD);
    await t.service.handle({ ...start, sampleRate: 48_000 });
    for (let i = 0; i < 10; i++) {
      await t.service.handle({ type: 'AUDIO_CHUNK', sessionId: 1, samples: new Float32Array(480) });
    }
    await t.service.handle({ type: 'FINISH_SESSION', sessionId: 1 });
    expect(t.engine.push.mock.calls.reduce((sum, [samples]) => sum + samples.length, 0)).toBe(1600);
  });

  it('ignores audio after cancellation', async () => {
    const t = setup();
    await t.service.handle(LOAD);
    await t.service.handle(start);
    await t.service.handle({ type: 'CANCEL_SESSION', sessionId: 1 });
    await t.service.handle({ type: 'AUDIO_CHUNK', sessionId: 1, samples: new Float32Array(5) });
    expect(t.engine.cancel).toHaveBeenCalledOnce();
    expect(t.engine.push).not.toHaveBeenCalled();
    expect(t.types()).not.toContain('ERROR');
  });

  it('reports a missing language, a missing model and a crash', async () => {
    const wrong = setup({ broken: true });
    await wrong.service.handle(LOAD);
    expect(wrong.responses.at(-1)).toMatchObject({ type: 'ERROR', code: 'model-load-failed' });
    const t = setup();
    await t.service.handle(start);
    expect(t.responses.at(-1)).toMatchObject({ type: 'ERROR', code: 'recognition-failed', sessionId: 1 });
    await t.service.handle(LOAD);
    await t.service.handle(start);
    t.engine.push.mockImplementation(() => {
      throw new WebAssembly.RuntimeError('unreachable');
    });
    await t.service.handle({ type: 'AUDIO_CHUNK', sessionId: 1, samples: new Float32Array(5) });
    expect(t.responses.at(-1)).toEqual({ type: 'ERROR', code: 'engine-crashed', message: 'unreachable' });
  });
});

describe('automatic language detection', () => {
  const AUTO = { type: 'LOAD_MODEL', installed: ['en', 'hi'], active: ['en', 'hi'] };
  const finish = { type: 'FINISH_SESSION', sessionId: 1 };
  const hears = (language: LanguageCode, probability: number) => (samples: Float32Array) => ({
    language,
    probability,
    speechSeconds: samples.length / 16_000,
  });

  async function startAuto() {
    const t = setup();
    await t.service.handle(AUTO);
    await t.service.handle(start);
    return t;
  }

  it('is not used for a single language', async () => {
    const t = setup();
    await t.service.handle({ ...AUTO, active: ['en'] });
    await t.service.handle(start);
    await t.push(10);
    await t.service.handle(finish);
    expect(t.detect).not.toHaveBeenCalled();
    expect(t.text().language).toBeNull();
  });

  it('recognizes the recording from its beginning when the language is another one', async () => {
    const t = await startAuto();
    t.detect.mockImplementation(hears('hi', 0.95));
    for (let n = 0; n < 12; n++) await t.push(0.5);
    await t.service.handle(finish);
    expect(t.detect.mock.calls[0]![1]).toEqual(['en', 'hi']);
    expect(t.engine.cancel).toHaveBeenCalledOnce();
    expect(t.hindi.start).toHaveBeenCalledWith('hi');
    expect(pushed(t.hindi)).toBe(6);
    expect(t.text()).toMatchObject({ language: 'hi', committed: [{ text: 'hi' }] });
  });

  it('keeps to one language and stops listening for it', async () => {
    const t = await startAuto();
    t.detect.mockImplementation(hears('en', 0.95));
    for (let n = 0; n < 12; n++) await t.push(0.5);
    const calls = t.detect.mock.calls.length;
    t.detect.mockImplementation(hears('hi', 0.99));
    for (let n = 0; n < 60; n++) await t.push(0.5);
    await t.service.handle(finish);
    expect(t.detect).toHaveBeenCalledTimes(calls);
    expect(t.hindi.start).not.toHaveBeenCalled();
    expect(t.text().language).toBe('en');
  });

  it('decides a short recording at its end, unless it is a mere guess', async () => {
    for (const [probability, language] of [
      [0.5, 'hi'],
      [0.3, 'en'],
    ] as const) {
      const t = await startAuto();
      t.detect.mockImplementation(hears('hi', probability));
      await t.push(0.8);
      await t.service.handle(finish);
      expect(t.text().language).toBe(language);
    }
  });

  it('works without any speech', async () => {
    const t = await startAuto();
    for (let n = 0; n < 130; n++) await t.push(0.5);
    await t.service.handle(finish);
    expect(t.types().at(-1)).toBe('SESSION_FINISHED');
    expect(t.text().language).toBe('en');
  });
});

describe('LanguageChoice', () => {
  const detection = (language: LanguageCode, probability: number, speechSeconds: number) => ({
    language,
    probability,
    speechSeconds,
  });

  it('asks for more certainty the less it heard', () => {
    const choice = new LanguageChoice('en');
    choice.consider(detection('hi', 0.8, 1));
    expect(choice.language).toBe('en');
    choice.consider(detection('hi', 0.8, 2));
    expect(choice.language).toBe('hi');
  });

  it('does not count pauses as speech', () => {
    const choice = new LanguageChoice('en');
    choice.consider(detection('hi', 0.99, 0.4));
    expect(choice.language).toBe('en');
    expect(choice.nextCheckSeconds).toBe(1);
  });

  it('corrects an early mistake only on a clearly surer answer, then settles', () => {
    const choice = new LanguageChoice('en');
    choice.consider(detection('hi', 0.9, 1));
    choice.consider(detection('te', 0.76, 2));
    expect(choice.language).toBe('hi');
    choice.consider(detection('te', 0.9, 5));
    expect(choice.language).toBe('te');
    expect(choice.settled).toBe(true);
  });
});

describe('WorkerSpeechEngine', () => {
  class FakeWorker {
    static all: FakeWorker[] = [];
    onmessage: ((event: { data: AsrResponse }) => void) | null = null;
    onerror: ((event: { message: string; preventDefault(): void }) => void) | null = null;
    readonly postMessage = vi.fn();
    readonly terminate = vi.fn();
    constructor() {
      FakeWorker.all.push(this);
    }
    reply = (data: AsrResponse) => this.onmessage!({ data });
  }
  beforeEach(() => void (FakeWorker.all = []));
  const create = () => {
    const engine = new WorkerSpeechEngine(
      () => new FakeWorker() as unknown as Worker,
      () => ({
        installed: ['en'],
        active: ['en'],
        first: 'en',
      }),
    );
    const onFailure = vi.fn();
    engine.onFailure(onFailure);
    return { engine, onFailure };
  };

  it('delivers events of the current session only', async () => {
    const { engine } = create();
    const onEvents = vi.fn();
    engine.startSession(48_000, onEvents);
    const worker = FakeWorker.all[0]!;
    worker.reply({ type: 'EVENTS', sessionId: 1, events: [] });
    engine.cancelSession();
    worker.reply({ type: 'EVENTS', sessionId: 1, events: [] });
    engine.startSession(48_000, onEvents);
    worker.reply({ type: 'EVENTS', sessionId: 1, events: [] });
    expect(onEvents).toHaveBeenCalledOnce();
    const finished = engine.finishSession();
    worker.reply({ type: 'SESSION_FINISHED', sessionId: 2 });
    await finished;
  });

  it('replaces a crashed worker', async () => {
    const { engine, onFailure } = create();
    engine.startSession(48_000, () => {});
    const finishing = engine.finishSession();
    FakeWorker.all[0]!.onerror!({ message: 'boom', preventDefault: () => {} });
    await expect(finishing).rejects.toMatchObject({ code: 'engine-crashed' });
    expect(onFailure).toHaveBeenCalledOnce();
    expect(FakeWorker.all[0]!.terminate).toHaveBeenCalled();
    const query = engine.isModelCached();
    FakeWorker.all[1]!.reply({ type: 'MODEL_STATUS', cached: true });
    expect(await query).toBe(true);
  });

  it('starts over with a new worker when other languages are loaded', async () => {
    const { engine } = create();
    const first = engine.loadModel(() => {});
    FakeWorker.all[0]!.reply({ type: 'MODEL_READY', languages: ['en'], engineVersion: 10 });
    await first;
    const second = engine.loadModel(() => {});
    expect(FakeWorker.all[0]!.terminate).toHaveBeenCalled();
    FakeWorker.all[1]!.reply({ type: 'MODEL_READY', languages: ['en'], engineVersion: 10 });
    await second;
  });
});
