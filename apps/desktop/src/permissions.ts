import { type Session, app, shell, systemPreferences } from 'electron';
import { isAppUrl } from './origin';

/** The app's own page may use the microphone. Everything else is refused, including the camera. */
export function restrictPermissions(session: Session): void {
  session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const audioOnly =
      permission === 'media' &&
      'mediaTypes' in details &&
      details.mediaTypes?.length === 1 &&
      details.mediaTypes[0] === 'audio';
    callback(audioOnly && details.isMainFrame && isAppUrl(details.requestingUrl));
  });
  session.setPermissionCheckHandler(
    (_contents, permission, origin, details) =>
      permission === 'media' && details.mediaType !== 'video' && isAppUrl(origin.replace(/\/$/, '')),
  );
}

export async function requestMicrophone(): Promise<boolean> {
  // Automated tests replace the microphone; the system has nothing to ask about then.
  if (app.commandLine.hasSwitch('use-fake-device-for-media-stream')) return true;
  if (process.platform === 'darwin') return systemPreferences.askForMediaAccess('microphone');
  if (process.platform === 'win32') return systemPreferences.getMediaAccessStatus('microphone') !== 'denied';
  return true;
}

const MICROPHONE_SETTINGS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  win32: 'ms-settings:privacy-microphone',
};

export async function openMicrophoneSettings(): Promise<void> {
  const url = MICROPHONE_SETTINGS[process.platform];
  if (url) await shell.openExternal(url);
}
