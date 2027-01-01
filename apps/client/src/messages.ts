import { APP_NAME, type ErrorCode } from '@voice/core';

interface Explanation {
  readonly title: string;
  readonly detail: string;
}

function microphoneHelp(platform: string | null): string {
  switch (platform) {
    case null:
      return 'Click the icon next to the address bar, allow the microphone, then try again.';
    case 'darwin':
      return `Open System Settings → Privacy & Security → Microphone, turn on ${APP_NAME}, then reopen the app.`;
    case 'win32':
      return 'Open Settings → Privacy & security → Microphone and allow desktop apps to use it.';
    default:
      return 'Allow microphone access in your system settings, then try again.';
  }
}

/** `platform` is null in a browser. */
export function explainError(code: ErrorCode, platform: string | null): Explanation {
  switch (code) {
    case 'microphone-denied':
      return { title: 'Microphone access is off', detail: microphoneHelp(platform) };
    case 'microphone-missing':
      return { title: 'No microphone found', detail: 'Connect a microphone and try again.' };
    case 'microphone-busy':
      return {
        title: 'The microphone is not available',
        detail: 'Another app may be using it. Close it and try again.',
      };
    case 'audio-unsupported':
      return {
        title: 'Recording could not start',
        detail: 'Try again. In a browser, use a current version over HTTPS.',
      };
    case 'model-download-failed':
      return { title: 'The download did not finish', detail: 'Check your internet connection and try again.' };
    case 'model-corrupt':
      return { title: 'The download was damaged', detail: 'It was discarded. Please try again.' };
    case 'model-load-failed':
      return {
        title: 'The speech model could not be loaded',
        detail: 'Try again. If it keeps failing, restart the app.',
      };
    case 'engine-crashed':
    case 'recognition-failed':
      return { title: 'Transcription stopped unexpectedly', detail: 'Try again to restart it. Nothing was copied.' };
  }
}

export const formatElapsed = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export const formatMegabytes = (bytes: number): string => `${Math.round(bytes / 1_000_000)} MB`;

/** How long ago something happened, short enough for a list. */
export function formatAgo(time: number, now: number): string {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}
