import { WorkerSpeechEngine } from '@voice/asr';
import AsrWorker from '@voice/asr/worker?worker';
import { MicrophoneRecorder } from '@voice/audio';
import workletUrl from '@voice/audio/worklet?worker&url';
import {
  AppError,
  type ClipboardWriter,
  type DesktopApi,
  DictationController,
  type DictationSnapshot,
  type IndicatorState,
  type Recorder,
} from '@voice/core';
import { languageSelection, preferences } from './preferences';

declare global {
  interface Window {
    /** Present only in the desktop app. */
    readonly desktop?: DesktopApi;
  }
}

export const desktop: DesktopApi | null = window.desktop ?? null;

function createRecorder(): Recorder {
  const microphone = new MicrophoneRecorder(workletUrl);
  if (!desktop) return microphone;
  return {
    async start(options) {
      // macOS delivers silence instead of an error when access is missing, so ask first.
      if (!(await desktop.requestMicrophone())) throw new AppError('microphone-denied');
      return microphone.start(options);
    },
  };
}

function createClipboard(): ClipboardWriter {
  if (desktop) return { writeText: (text) => desktop.writeClipboard(text) };
  return {
    writeText: (text) =>
      navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard access')),
  };
}

export const controller = new DictationController({
  engine: new WorkerSpeechEngine(() => new AsrWorker(), languageSelection),
  recorder: createRecorder(),
  clipboard: createClipboard(),
  preferences: preferences.get,
});

export function indicatorFor({ state, notice }: DictationSnapshot): IndicatorState {
  switch (state.phase) {
    case 'recording':
      return 'recording';
    case 'finalizing':
      return 'processing';
    case 'copied':
      return 'copied';
    case 'clipboard-fallback':
    case 'error':
      return 'attention';
    case 'ready':
      return notice ? 'no-speech' : 'idle';
    default:
      return 'idle';
  }
}

/** Connects the global shortcut and the floating indicator. */
export function connectDesktop(api: DesktopApi): void {
  let shown: IndicatorState = 'idle';
  controller.subscribe(() => {
    const next = indicatorFor(controller.getSnapshot());
    if (next === shown) return;
    shown = next;
    api.setIndicator(next);
  });
  controller.subscribeLevel((level) => api.setIndicatorLevel(level));
  api.onToggle(() => {
    const { phase } = controller.getSnapshot().state;
    // There is no model yet: show the window instead of ignoring the shortcut.
    if (phase === 'model-missing' || phase === 'downloading-model') api.showSetup();
    void controller.toggle();
  });
  api.onStop(() => void controller.stop());
  api.onCancel(() => controller.cancel());
}
