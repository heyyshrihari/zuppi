import { AppError, type AsrEvent, type ModelProgress, type SpeechEngine } from '@voice/core';
import type { AsrRequest, AsrResponse } from './protocol';
import type { LanguageCode } from './registry';

type ResponseType = AsrResponse['type'];

export interface LanguageSelection {
  /** Downloaded languages. */
  readonly installed: readonly LanguageCode[];
  /** One language, or several to tell apart by listening. */
  readonly active: readonly LanguageCode[];
  /** Where a recording starts: the chosen language, or the one of the last recording. */
  readonly first: LanguageCode;
}

interface Pending {
  readonly until: ResponseType;
  readonly resolve: (response: AsrResponse) => void;
  readonly reject: (error: AppError) => void;
}

/** The main-thread side of the ASR worker. Starts a worker when one is needed and replaces it after a crash. */
export class WorkerSpeechEngine implements SpeechEngine {
  #worker: Worker | null = null;
  #pending: Pending | null = null;
  #sessionId = 0;
  #sessionActive = false;
  #onEvents: (events: readonly AsrEvent[]) => void = () => {};
  #onProgress: (progress: ModelProgress) => void = () => {};
  #onFailure: (error: AppError) => void = () => {};

  constructor(
    private readonly createWorker: () => Worker,
    private readonly selection: () => LanguageSelection,
  ) {}

  onFailure(listener: (error: AppError) => void): void {
    this.#onFailure = listener;
  }

  async isModelCached(): Promise<boolean> {
    const response = await this.#request(
      { type: 'QUERY_MODEL', installed: this.selection().installed },
      'MODEL_STATUS',
    );
    return response.type === 'MODEL_STATUS' && response.cached;
  }

  async loadModel(onProgress: (progress: ModelProgress) => void): Promise<void> {
    // Ending the worker is what frees the models of an earlier selection.
    this.#terminate();
    this.#onProgress = onProgress;
    const { installed, active } = this.selection();
    await this.#request({ type: 'LOAD_MODEL', installed, active }, 'MODEL_READY');
  }

  async clearModel(): Promise<void> {
    // A new worker, because ending the old one is what frees the loaded model.
    this.#terminate();
    await this.#request({ type: 'CLEAR_MODEL' }, 'MODEL_CLEARED');
  }

  startSession(sampleRate: number, onEvents: (events: readonly AsrEvent[]) => void): void {
    this.#sessionId += 1;
    this.#sessionActive = true;
    this.#onEvents = onEvents;
    this.#post({
      type: 'START_SESSION',
      sessionId: this.#sessionId,
      language: this.selection().first,
      sampleRate,
    });
  }

  pushAudio(samples: Float32Array<ArrayBuffer>): void {
    if (!this.#sessionActive) return;
    this.#post({ type: 'AUDIO_CHUNK', sessionId: this.#sessionId, samples }, [samples.buffer]);
  }

  async finishSession(): Promise<void> {
    if (!this.#sessionActive) throw new AppError('recognition-failed', 'no active session');
    await this.#request({ type: 'FINISH_SESSION', sessionId: this.#sessionId }, 'SESSION_FINISHED');
  }

  cancelSession(): void {
    if (!this.#sessionActive) return;
    this.#sessionActive = false;
    this.#rejectPending(new AppError('recognition-failed', 'cancelled'));
    this.#post({ type: 'CANCEL_SESSION', sessionId: this.#sessionId });
  }

  dispose(): void {
    this.#terminate();
  }

  #request(request: AsrRequest, until: ResponseType): Promise<AsrResponse> {
    if (this.#pending) return Promise.reject(new AppError('recognition-failed', 'the engine is busy'));
    return new Promise((resolve, reject) => {
      this.#pending = { until, resolve, reject };
      this.#post(request);
    });
  }

  #post(request: AsrRequest, transfer: Transferable[] = []): void {
    this.#worker ??= this.#spawn();
    this.#worker.postMessage(request, transfer);
  }

  #spawn(): Worker {
    const worker = this.createWorker();
    worker.onmessage = (event: MessageEvent<AsrResponse>) => {
      if (worker === this.#worker) this.#receive(event.data);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      if (worker === this.#worker) this.#crash(new AppError('engine-crashed', event.message || 'worker error'));
    };
    return worker;
  }

  #receive(response: AsrResponse): void {
    if ('sessionId' in response && (response.sessionId !== this.#sessionId || !this.#sessionActive)) return;
    switch (response.type) {
      case 'EVENTS':
        this.#onEvents(response.events);
        return;
      case 'MODEL_PROGRESS':
        this.#onProgress({
          stage: 'downloading',
          loadedBytes: response.loadedBytes,
          totalBytes: response.totalBytes,
        });
        return;
      case 'MODEL_LOADING':
        this.#onProgress({ stage: 'loading' });
        return;
      case 'ERROR':
        this.#crash(new AppError(response.code, response.message));
        return;
      default:
        if (response.type === 'SESSION_FINISHED') this.#sessionActive = false;
        if (this.#pending?.until !== response.type) return;
        this.#settle()?.resolve(response);
    }
  }

  /** Any error ends the worker: a clean restart from the cached model is cheaper than reasoning about leftovers. */
  #crash(error: AppError): void {
    const pending = this.#settle();
    this.#terminate();
    // The controller learns first that the model is gone; the rejection then arrives for an ended session.
    if (pending?.until !== 'MODEL_READY' && pending?.until !== 'MODEL_STATUS') this.#onFailure(error);
    pending?.reject(error);
  }

  #terminate(): void {
    this.#worker?.terminate();
    this.#worker = null;
    this.#sessionActive = false;
    this.#rejectPending(new AppError('engine-crashed', 'the engine was stopped'));
  }

  #rejectPending(error: AppError): void {
    this.#settle()?.reject(error);
  }

  #settle(): Pending | null {
    const pending = this.#pending;
    this.#pending = null;
    return pending;
  }
}
