import type { AppError } from './errors';
import type { AsrEvent } from './transcript';

/** Speech recognition, whatever engine is behind it. */
export interface SpeechEngine {
  isModelCached(): Promise<boolean>;
  loadModel(onProgress: (progress: ModelProgress) => void): Promise<void>;
  /** Unloads the model and deletes the downloaded files. */
  clearModel(): Promise<void>;
  startSession(sampleRate: number, onEvents: (events: readonly AsrEvent[]) => void): void;
  /** Takes ownership of the samples: mono, at the session's sample rate. */
  pushAudio(samples: Float32Array<ArrayBuffer>): void;
  /** Resolves after the last events were delivered. */
  finishSession(): Promise<void>;
  cancelSession(): void;
  /** Called when the engine dies outside a request. The model has to be loaded again. */
  onFailure(listener: (error: AppError) => void): void;
  dispose(): void;
}

export type ModelProgress =
  | { readonly stage: 'downloading'; readonly loadedBytes: number; readonly totalBytes: number }
  | { readonly stage: 'loading' };

export interface RecorderOptions {
  readonly deviceId: string | null;
  readonly signal: AbortSignal;
  readonly onSamples: (samples: Float32Array<ArrayBuffer>) => void;
  /** Peak level of the newest chunk, 0 to 1. */
  readonly onLevel: (level: number) => void;
  /** The device disappeared while recording. The microphone is already released. */
  readonly onLost: () => void;
}

export interface Recording {
  readonly sampleRate: number;
  /** Delivers the remaining samples and releases the microphone. */
  stop(): Promise<void>;
  /** Releases the microphone at once. */
  cancel(): void;
}

export interface Recorder {
  start(options: RecorderOptions): Promise<Recording>;
}

export interface ClipboardWriter {
  writeText(text: string): Promise<void>;
}
