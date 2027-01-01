import { Resampler } from '@voice/audio';
import { type AsrEvent, type ErrorCode, toAppError } from '@voice/core';
import { type ModelLoader, gunzip } from './model-loader';
import { type AsrRequest, type AsrResponse, parseDetection, parseEvents, parseRequest } from './protocol';
import { type Detection, LanguageChoice } from './language-choice';
import {
  DETECTOR_FILE,
  type LanguageCode,
  MODEL_PACKS,
  type ModelFile,
  VAD_FILE,
  filesFor,
  languageOf,
  packsFor,
} from './registry';

const ENGINE_SAMPLE_RATE = 16_000;
/** Audio kept to recognize it again in another language. The language is clear long before. */
const MAX_HEARD_SECONDS = 60;

/** What the service needs from the WebAssembly adapter. */
export interface EngineBinding {
  languages(): string[];
  start(language: string): void;
  push(samples: Float32Array): unknown;
  finish(): unknown;
  cancel(): void;
}

export interface DetectorBinding {
  detect(samples: Float32Array, candidates: string[]): unknown;
}

export interface ServiceDependencies {
  readonly loader: Pick<ModelLoader, 'isCached' | 'load' | 'clear'>;
  readonly createEngine: (asr: Uint8Array, vad: Uint8Array) => Promise<{ engine: EngineBinding; version: number }>;
  readonly createDetector: (model: Uint8Array, vad: Uint8Array) => Promise<DetectorBinding>;
  readonly post: (response: AsrResponse) => void;
}

interface Session {
  readonly id: number;
  readonly resampler: Resampler | null;
  engine: EngineBinding;
  language: LanguageCode;
  /** Set while the language is still open. */
  choice: LanguageChoice | null;
  /** The recording so far, at 16 kHz. Dropped as soon as the language is settled. */
  heard: Float32Array[];
  heardSamples: number;
  /** When to ask the detector again, in samples. */
  nextCheck: number;
}

/** The worker's logic: owns the engines of the active languages and at most one session. */
export class AsrService {
  #engines: ReadonlyMap<LanguageCode, EngineBinding> | null = null;
  #detector: DetectorBinding | null = null;
  #session: Session | null = null;

  constructor(private readonly deps: ServiceDependencies) {}

  async handle(message: unknown): Promise<void> {
    const request = parseRequest(message);
    if (!request) {
      this.#fail('recognition-failed', new Error('malformed request'));
      return;
    }
    try {
      await this.#dispatch(request);
    } catch (error) {
      if ('sessionId' in request) {
        this.#session = null;
        this.#fail('recognition-failed', error, request.sessionId);
      } else {
        this.#fail('model-load-failed', error);
      }
    }
  }

  // Session messages are handled without awaiting, so audio is processed in the order it was sent.
  #dispatch(request: AsrRequest): Promise<void> | void {
    switch (request.type) {
      case 'QUERY_MODEL':
        return this.#query(request);
      case 'LOAD_MODEL':
        return this.#load(request);
      case 'CLEAR_MODEL':
        return this.deps.loader.clear().then(() => this.deps.post({ type: 'MODEL_CLEARED' }));
      case 'START_SESSION':
        return this.#start(request);
      case 'AUDIO_CHUNK':
        return this.#push(request);
      case 'FINISH_SESSION':
        return this.#finish(request);
      case 'CANCEL_SESSION':
        if (this.#session?.id !== request.sessionId) return;
        this.#session.engine.cancel();
        this.#session = null;
        return;
    }
  }

  async #query({ installed }: Extract<AsrRequest, { type: 'QUERY_MODEL' }>): Promise<void> {
    this.deps.post({ type: 'MODEL_STATUS', cached: await this.deps.loader.isCached(filesFor(installed)) });
  }

  async #load({ installed, active }: Extract<AsrRequest, { type: 'LOAD_MODEL' }>): Promise<void> {
    if (this.#engines) throw new Error('a model is already loaded');
    const { loader, post, createEngine, createDetector } = this.deps;
    const files = filesFor(installed);
    const contents = await loader.load(files, (loadedBytes, totalBytes) =>
      post({ type: 'MODEL_PROGRESS', loadedBytes, totalBytes }),
    );
    post({ type: 'MODEL_LOADING' });
    const unpack = (file: ModelFile) => gunzip(contents[files.indexOf(file)]!);
    const vad = await unpack(VAD_FILE);

    const engines = new Map<LanguageCode, EngineBinding>();
    let engineVersion = 0;
    // One after the other, so that only one unpacked file is in memory besides the engines.
    for (const pack of packsFor(active)) {
      const { engine, version } = await createEngine(await unpack(MODEL_PACKS[pack].file), vad);
      const languages = engine.languages();
      for (const code of active.filter((language) => languageOf(language).pack === pack)) {
        if (!languages.includes(code)) throw new Error('the model does not have the expected languages');
        engines.set(code, engine);
      }
      engineVersion = version;
    }
    if (active.length > 1) this.#detector = await createDetector(await unpack(DETECTOR_FILE), vad);
    this.#engines = engines;
    post({ type: 'MODEL_READY', languages: [...engines.keys()], engineVersion });
  }

  #start({ sessionId, language, sampleRate }: Extract<AsrRequest, { type: 'START_SESSION' }>): void {
    const engine = this.#engines?.get(language);
    if (!engine) throw new Error('the language is not loaded');
    engine.start(language);
    const choice = this.#detector ? new LanguageChoice(language) : null;
    this.#session = {
      id: sessionId,
      resampler: sampleRate === ENGINE_SAMPLE_RATE ? null : new Resampler(sampleRate, ENGINE_SAMPLE_RATE),
      engine,
      language,
      choice,
      heard: [],
      heardSamples: 0,
      nextCheck: (choice?.nextCheckSeconds ?? 0) * ENGINE_SAMPLE_RATE,
    };
    if (choice) this.#emit(sessionId, [{ type: 'language', language }]);
  }

  #push({ sessionId, samples }: Extract<AsrRequest, { type: 'AUDIO_CHUNK' }>): void {
    const session = this.#session;
    if (session?.id !== sessionId) return;
    this.#feed(session, session.resampler?.process(samples) ?? samples);
  }

  #finish({ sessionId }: Extract<AsrRequest, { type: 'FINISH_SESSION' }>): void {
    const session = this.#session;
    if (session?.id !== sessionId) throw new Error('no such session');
    if (session.resampler) this.#feed(session, session.resampler.flush());
    if (session.choice) {
      session.choice.conclude(this.#detect(session));
      this.#applyChoice(session, session.choice);
    }
    this.#emit(sessionId, parseEvents(session.engine.finish()));
    this.#session = null;
    this.deps.post({ type: 'SESSION_FINISHED', sessionId });
  }

  #feed(session: Session, samples: Float32Array): void {
    if (samples.length === 0) return;
    const { choice } = session;
    if (choice) {
      session.heard.push(samples);
      session.heardSamples += samples.length;
      if (session.heardSamples >= session.nextCheck) {
        const detection = this.#detect(session);
        if (detection) choice.consider(detection);
        if (session.heardSamples >= MAX_HEARD_SECONDS * ENGINE_SAMPLE_RATE) choice.conclude(detection);
        // At least half a second more: the speech so far may have been too short because of pauses.
        session.nextCheck = Math.max(
          choice.nextCheckSeconds * ENGINE_SAMPLE_RATE,
          session.heardSamples + ENGINE_SAMPLE_RATE / 2,
        );
        // Recognizes the recording again, including these samples, if the language changed.
        if (this.#applyChoice(session, choice)) return;
      }
    }
    this.#emit(session.id, parseEvents(session.engine.push(samples)));
  }

  #detect({ heard, heardSamples }: Session): Detection | null {
    if (heardSamples === 0) return null;
    return parseDetection(this.#detector!.detect(concatenate(heard, heardSamples), [...this.#engines!.keys()]));
  }

  /** Switches to the chosen language if it is a different one. Returns whether it did. */
  #applyChoice(session: Session, choice: LanguageChoice): boolean {
    const engine = this.#engines!.get(choice.language)!;
    const changed = choice.language !== session.language;
    if (changed) {
      session.engine.cancel();
      session.engine = engine;
      session.language = choice.language;
      engine.start(choice.language);
      this.#emit(session.id, [{ type: 'language', language: choice.language }]);
      this.#emit(session.id, parseEvents(engine.push(concatenate(session.heard, session.heardSamples))));
    }
    if (choice.settled) {
      session.choice = null;
      session.heard = [];
      session.heardSamples = 0;
    }
    return changed;
  }

  #emit(sessionId: number, events: readonly AsrEvent[]): void {
    if (events.length > 0) this.deps.post({ type: 'EVENTS', sessionId, events });
  }

  #fail(fallback: ErrorCode, error: unknown, sessionId?: number): void {
    // A WebAssembly trap leaves the engine's memory in an unknown state.
    const crashed = error instanceof WebAssembly.RuntimeError;
    const { code, message } = toAppError(error, crashed ? 'engine-crashed' : fallback);
    this.deps.post({ type: 'ERROR', code, message, ...(sessionId === undefined || crashed ? {} : { sessionId }) });
  }
}

function concatenate(chunks: readonly Float32Array[], length: number): Float32Array {
  const result = new Float32Array(length);
  let at = 0;
  for (const chunk of chunks) {
    result.set(chunk, at);
    at += chunk.length;
  }
  return result;
}
