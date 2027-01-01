import {
  type HistorySnapshot,
  INDICATOR_STATES,
  IPC,
  type IndicatorState,
  type Theme,
  isTheme,
  MAX_CLIPBOARD_LENGTH,
  isValidAccelerator,
} from '@voice/core';
import {
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type WebContents,
  app,
  clipboard,
  ipcMain,
  systemPreferences,
} from 'electron';
import { isAppUrl } from './origin';
import { openMicrophoneSettings, requestMicrophone } from './permissions';
import type { ShortcutManager } from './shortcut';

/** What the page may do with the clipboard history. */
export interface HistoryActions {
  readonly get: () => HistorySnapshot;
  readonly copy: (id: number) => Promise<boolean>;
  readonly clear: () => void;
  readonly setEnabled: (enabled: boolean) => void;
  readonly requestAccess: () => Promise<void>;
  /** Records a copy made by the app itself without delay. */
  readonly check: () => void;
}

interface IpcContext {
  readonly contents: () => WebContents | null;
  readonly shortcut: ShortcutManager;
  readonly theme: { readonly get: () => Theme; readonly set: (theme: Theme) => void };
  readonly history: HistoryActions;
  readonly onIndicator: (state: IndicatorState) => void;
  /** The shortcut was pressed before there is a speech model. */
  readonly onSetupNeeded: () => void;
  readonly onIndicatorLevel: (level: number) => void;
}

const isIndicatorState = (value: unknown): value is IndicatorState =>
  (INDICATOR_STATES as readonly unknown[]).includes(value);

export function registerIpc({
  contents,
  shortcut,
  theme,
  history,
  onSetupNeeded,
  onIndicator,
  onIndicatorLevel,
}: IpcContext): void {
  /** Only the top frame of the main window, showing the app's own page, may call in. */
  const isTrusted = (event: IpcMainEvent | IpcMainInvokeEvent) =>
    event.sender === contents() && event.senderFrame?.parent === null && isAppUrl(event.senderFrame.url);

  const handle = (channel: string, handler: (argument: unknown) => unknown) =>
    ipcMain.handle(channel, (event, argument: unknown) => {
      if (!isTrusted(event)) throw new Error('untrusted sender');
      return handler(argument);
    });

  handle(IPC.writeClipboard, async (text) => {
    if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_CLIPBOARD_LENGTH) {
      throw new TypeError('invalid clipboard text');
    }
    await clipboard.writeText(text);
    history.check();
  });
  handle(IPC.requestMicrophone, requestMicrophone);
  handle(IPC.openMicrophoneSettings, openMicrophoneSettings);
  handle(IPC.getShortcut, () => shortcut.status());
  handle(IPC.setShortcut, (accelerator) => {
    if (!isValidAccelerator(accelerator)) throw new TypeError('invalid shortcut');
    return shortcut.change(accelerator);
  });
  handle(IPC.setStopShortcut, (accelerator) => {
    if (accelerator !== null && !isValidAccelerator(accelerator)) throw new TypeError('invalid shortcut');
    return shortcut.changeStop(accelerator);
  });
  handle(IPC.suggestShortcuts, () => shortcut.suggest());
  handle(IPC.suspendShortcut, (suspended) => shortcut.suspend(suspended === true));

  handle(IPC.getHistory, () => history.get());
  handle(IPC.copyFromHistory, (id) => {
    if (!Number.isSafeInteger(id)) throw new TypeError('invalid entry');
    return history.copy(id as number);
  });
  handle(IPC.clearHistory, () => history.clear());
  handle(IPC.setHistoryEnabled, (enabled) => history.setEnabled(enabled === true));
  handle(IPC.requestClipboardAccess, () => history.requestAccess());

  // Development builds would register Electron itself.
  const openAtLogin = () =>
    app.isPackaged && process.platform !== 'linux' ? app.getLoginItemSettings().openAtLogin : null;
  handle(IPC.getOpenAtLogin, openAtLogin);
  handle(IPC.setOpenAtLogin, (open) => {
    if (openAtLogin() !== null) app.setLoginItemSettings({ openAtLogin: open === true });
    return openAtLogin();
  });

  handle(IPC.getTheme, () => theme.get());
  handle(IPC.setTheme, (value) => {
    if (!isTheme(value)) throw new TypeError('invalid theme');
    theme.set(value);
  });
  handle(IPC.getAccentColor, () =>
    process.platform === 'linux' ? null : `#${systemPreferences.getAccentColor().slice(0, 6)}`,
  );

  ipcMain.on(IPC.showSetup, (event) => {
    if (isTrusted(event)) onSetupNeeded();
  });
  ipcMain.on(IPC.setIndicatorLevel, (event, level: unknown) => {
    if (isTrusted(event) && typeof level === 'number' && level >= 0 && level <= 1) onIndicatorLevel(level);
  });
  ipcMain.on(IPC.setIndicator, (event, state: unknown) => {
    if (isTrusted(event) && isIndicatorState(state)) onIndicator(state);
  });
}
