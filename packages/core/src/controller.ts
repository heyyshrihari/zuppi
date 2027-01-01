import { copyText } from './clipboard';
import { type AppError, toAppError } from './errors';
import { type MachineEvent, type MachineState, transition } from './machine';
import type { ClipboardWriter, ModelProgress, Recorder, Recording, SpeechEngine } from './ports';
import { EMPTY_TRANSCRIPT, type Transcript, finishTranscript, reduceTranscript, wordsToText } from './transcript';

/** A forgotten recording ends by itself, so the microphone cannot stay open indefinitely. */
export const MAX_RECORDING_MS = 30 * 60 * 1000;

export interface DictationSnapshot {
  readonly state: MachineState;
  readonly transcript: Transcript;
  /** The final text of the last finished recording; empty while a new one runs. */
  readonly finalText: string;
  readonly progress: { readonly loadedBytes: number; readonly totalBytes: number } | null;
  readonly recordingSince: number | null;
  /** Something to tell the user about the last recording. */
  readonly notice: 'no-speech' | 'microphone-lost' | null;
}

export interface DictationPreferences {
  readonly autoCopy: boolean;
  readonly deviceId: string | null;
}

export interface DictationDependencies {
  readonly engine: SpeechEngine;
  readonly recorder: Recorder;
  readonly clipboard: ClipboardWriter;
  readonly preferences: () => DictationPreferences;
  readonly now?: () => number;
}

interface Session {
  readonly abort: AbortController;
  recording: Recording | null;
  timeout: ReturnType<typeof setTimeout> | null;
  microphoneLost: boolean;
}

/** Runs the whole flow: model, microphone, recognition, clipboard. Independent of React, the DOM and Electron. */
export class DictationController {
  readonly #deps: DictationDependencies;
  readonly #listeners = new Set<() => void>();
  readonly #levelListeners = new Set<(level: number) => void>();
  /** The current recording. Results that arrive for any other session are stale and ignored. */
  #session: Session | null = null;
  #modelReady = false;
  #snapshot: DictationSnapshot = {
    state: { phase: 'starting' },
    transcript: EMPTY_TRANSCRIPT,
    finalText: '',
    progress: null,
    recordingSince: null,
    notice: null,
  };

  constructor(dependencies: DictationDependencies) {
    this.#deps = dependencies;
    dependencies.engine.onFailure((error) => {
      this.#modelReady = false;
      this.#fail(error);
    });
  }

  readonly getSnapshot = (): DictationSnapshot => this.#snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Levels change many times a second, so they bypass the snapshot. */
  readonly subscribeLevel = (listener: (level: number) => void): (() => void) => {
    this.#levelListeners.add(listener);
    return () => this.#levelListeners.delete(listener);
  };

  /** Loads the model if it was downloaded before; never downloads without being asked. */
  async initialize(): Promise<void> {
    if (this.#phase !== 'starting') return;
    let cached: boolean;
    try {
      cached = await this.#deps.engine.isModelCached();
    } catch (error) {
      this.#fail(toAppError(error, 'model-load-failed'));
      return;
    }
    if (this.#phase !== 'starting') return;
    if (cached) await this.loadModel();
    else this.#dispatch({ type: 'MODEL_MISSING' });
  }

  /** Loads the model, downloading it first if needed. Also the retry action after a model failure. */
  async loadModel(): Promise<void> {
    if (this.#modelReady || !this.#dispatch({ type: 'LOAD' })) return;
    try {
      await this.#deps.engine.loadModel((progress) => this.#onProgress(progress));
      this.#modelReady = true;
      this.#onProgress({ stage: 'loading' });
      this.#dispatch({ type: 'MODEL_READY' });
    } catch (error) {
      this.#fail(toAppError(error, 'model-load-failed'));
    }
  }

  /**
   * Loads the models again after other languages were chosen. Returns whether that worked; if the languages cannot be
   * loaded now because of a recording, nothing happens and the answer is false.
   */
  async reloadModel(): Promise<boolean> {
    // Without a model, the next setup loads the right languages anyway.
    if (this.#phase === 'model-missing') return true;
    if (!this.canReloadModel) return false;
    this.#modelReady = false;
    await this.loadModel();
    return this.#modelReady;
  }

  get canReloadModel(): boolean {
    return this.#phase === 'model-missing' || transition(this.#snapshot.state, { type: 'LOAD' }) !== null;
  }

  async clearModel(): Promise<void> {
    if (!this.#dispatch({ type: 'CLEAR_MODEL' })) return;
    this.#modelReady = false;
    try {
      await this.#deps.engine.clearModel();
      this.#dispatch({ type: 'MODEL_MISSING' });
    } catch (error) {
      this.#fail(toAppError(error, 'model-load-failed'));
    }
  }

  get canClearModel(): boolean {
    return transition(this.#snapshot.state, { type: 'CLEAR_MODEL' }) !== null;
  }

  /** What the button and the global shortcut do. */
  async toggle(): Promise<void> {
    if (this.#phase === 'recording') await this.stop();
    else if (this.#phase === 'requesting-microphone') this.cancel();
    else if (this.#snapshot.state.phase === 'error' && !this.#modelReady) await this.loadModel();
    else await this.start();
  }

  async start(): Promise<void> {
    if (!this.#dispatch({ type: 'START' })) return;
    const session: Session = { abort: new AbortController(), recording: null, timeout: null, microphoneLost: false };
    this.#session = session;
    this.#update({ transcript: EMPTY_TRANSCRIPT, finalText: '', notice: null });
    const { engine, recorder, preferences } = this.#deps;
    try {
      const recording = await recorder.start({
        deviceId: preferences().deviceId,
        signal: session.abort.signal,
        onSamples: (samples) => {
          if (this.#session === session) engine.pushAudio(samples);
        },
        onLevel: (level) => {
          if (this.#session === session) this.#levelListeners.forEach((listener) => listener(level));
        },
        onLost: () => {
          // Keep what was said so far.
          session.microphoneLost = true;
          if (this.#session === session) void this.stop();
        },
      });
      if (this.#session !== session) {
        recording.cancel();
        return;
      }
      session.recording = recording;
      engine.startSession(recording.sampleRate, (events) => {
        if (this.#session !== session) return;
        this.#update({ transcript: events.reduce(reduceTranscript, this.#snapshot.transcript) });
      });
      session.timeout = setTimeout(() => void this.stop(), MAX_RECORDING_MS);
      this.#update({ recordingSince: (this.#deps.now ?? Date.now)() });
      this.#dispatch({ type: 'MICROPHONE_READY' });
    } catch (error) {
      if (this.#session === session) this.#fail(toAppError(error, 'audio-unsupported'));
    }
  }

  async stop(): Promise<void> {
    const session = this.#session;
    if (!session?.recording || !this.#dispatch({ type: 'STOP' })) return;
    if (session.timeout) clearTimeout(session.timeout);
    this.#update({ recordingSince: null });
    try {
      await session.recording.stop();
      if (this.#session !== session) return;
      await this.#deps.engine.finishSession();
    } catch (error) {
      if (this.#session === session) this.#fail(toAppError(error, 'recognition-failed'));
      return;
    }
    if (this.#session !== session) return;
    const transcript = finishTranscript(this.#snapshot.transcript);
    const finalText = wordsToText(transcript.committed);
    const notice = session.microphoneLost ? 'microphone-lost' : finalText === '' ? 'no-speech' : null;
    this.#update({ transcript, finalText, notice });
    const result = this.#deps.preferences().autoCopy ? await copyText(this.#deps.clipboard, finalText) : 'empty';
    // Cancelled while the clipboard was being written: the user has moved on.
    if (this.#session !== session) return;
    this.#session = null;
    if (result === 'empty') this.#dispatch({ type: 'FINISHED' });
    else this.#dispatch({ type: result === 'copied' ? 'COPIED' : 'COPY_FAILED' });
  }

  /** Discards the current recording. Nothing is copied. */
  cancel(): void {
    if (!this.#session || !this.#dispatch({ type: 'CANCEL' })) return;
    this.#endSession();
    this.#update({ transcript: EMPTY_TRANSCRIPT, finalText: '' });
  }

  /** The explicit Copy button. */
  async copy(): Promise<void> {
    const { finalText } = this.#snapshot;
    const result = await copyText(this.#deps.clipboard, finalText);
    // A recording that started meanwhile owns the state now.
    if (result === 'empty' || this.#snapshot.finalText !== finalText) return;
    this.#dispatch({ type: result === 'copied' ? 'COPIED' : 'COPY_FAILED' });
  }

  dispose(): void {
    this.#endSession();
    this.#listeners.clear();
    this.#levelListeners.clear();
    this.#deps.engine.dispose();
  }

  get #phase() {
    return this.#snapshot.state.phase;
  }

  #onProgress(progress: ModelProgress): void {
    if (progress.stage === 'loading') {
      if (this.#phase === 'downloading-model') this.#dispatch({ type: 'LOAD' });
      this.#update({ progress: null });
      return;
    }
    if (this.#phase === 'loading-model') this.#dispatch({ type: 'DOWNLOAD' });
    this.#update({ progress: { loadedBytes: progress.loadedBytes, totalBytes: progress.totalBytes } });
  }

  #endSession(): void {
    const session = this.#session;
    if (!session) return;
    this.#session = null;
    if (session.timeout) clearTimeout(session.timeout);
    session.abort.abort();
    session.recording?.cancel();
    if (session.recording) this.#deps.engine.cancelSession();
    this.#update({ recordingSince: null });
  }

  #fail(error: AppError): void {
    this.#endSession();
    this.#update({ progress: null, transcript: finishTranscript(this.#snapshot.transcript) });
    this.#dispatch({ type: 'FAILED', error, modelReady: this.#modelReady });
  }

  #dispatch(event: MachineEvent): boolean {
    const state = transition(this.#snapshot.state, event);
    if (!state) return false;
    this.#update({ state });
    return true;
  }

  #update(change: Partial<DictationSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    this.#listeners.forEach((listener) => listener());
  }
}
