import type { AppError } from './errors';

export type Phase =
  | 'starting'
  | 'model-missing'
  | 'downloading-model'
  | 'loading-model'
  | 'clearing-model'
  | 'ready'
  | 'requesting-microphone'
  | 'recording'
  | 'finalizing'
  | 'copied'
  | 'clipboard-fallback'
  | 'error';

export type MachineState =
  | { readonly phase: Exclude<Phase, 'error'> }
  /** `modelReady`: whether recording can start again without loading the model first. */
  | { readonly phase: 'error'; readonly error: AppError; readonly modelReady: boolean };

export type MachineEvent =
  | { readonly type: 'MODEL_MISSING' }
  | { readonly type: 'DOWNLOAD' }
  | { readonly type: 'LOAD' }
  | { readonly type: 'MODEL_READY' }
  | { readonly type: 'CLEAR_MODEL' }
  | { readonly type: 'START' }
  | { readonly type: 'MICROPHONE_READY' }
  | { readonly type: 'STOP' }
  | { readonly type: 'CANCEL' }
  | { readonly type: 'FINISHED' }
  | { readonly type: 'COPIED' }
  | { readonly type: 'COPY_FAILED' }
  | { readonly type: 'FAILED'; readonly error: AppError; readonly modelReady: boolean };

type SimpleEvent = Exclude<MachineEvent['type'], 'FAILED'>;

/** Phases in which the model is loaded and no recording is in progress. */
const RESTING: Partial<Record<SimpleEvent, Phase>> = {
  START: 'requesting-microphone',
  CLEAR_MODEL: 'clearing-model',
  // Other languages were chosen.
  LOAD: 'loading-model',
  // The explicit Copy button works on the retained transcript.
  COPIED: 'copied',
  COPY_FAILED: 'clipboard-fallback',
};

const TRANSITIONS: Record<Phase, Partial<Record<SimpleEvent, Phase>>> = {
  starting: { MODEL_MISSING: 'model-missing', LOAD: 'loading-model' },
  'model-missing': { DOWNLOAD: 'downloading-model', LOAD: 'loading-model' },
  'downloading-model': { LOAD: 'loading-model' },
  // A corrupt cache entry is found while loading and downloaded again.
  'loading-model': { DOWNLOAD: 'downloading-model', MODEL_READY: 'ready', MODEL_MISSING: 'model-missing' },
  'clearing-model': { MODEL_MISSING: 'model-missing' },
  ready: RESTING,
  copied: RESTING,
  'clipboard-fallback': RESTING,
  'requesting-microphone': { MICROPHONE_READY: 'recording', CANCEL: 'ready' },
  recording: { STOP: 'finalizing', CANCEL: 'ready' },
  finalizing: { FINISHED: 'ready', COPIED: 'copied', COPY_FAILED: 'clipboard-fallback', CANCEL: 'ready' },
  error: { LOAD: 'loading-model', CLEAR_MODEL: 'clearing-model' },
};

/** The next state, or null when the event is not allowed in this state. */
export function transition(state: MachineState, event: MachineEvent): MachineState | null {
  if (event.type === 'FAILED') return { phase: 'error', error: event.error, modelReady: event.modelReady };
  if (state.phase === 'error' && state.modelReady && event.type === 'START') return { phase: 'requesting-microphone' };
  const phase = TRANSITIONS[state.phase][event.type];
  return phase && phase !== 'error' ? { phase } : null;
}
