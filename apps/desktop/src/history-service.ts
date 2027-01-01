import { join } from 'node:path';
import { ClipboardHistory, type HistorySnapshot, NO_HISTORY } from '@voice/core';
import { clipboard, powerMonitor, shell } from 'electron';
import { ClipboardMonitor } from './clipboard-monitor';
import type { HistoryActions } from './ipc';
import { openPasteboard } from './pasteboard';
import type { SettingsFile } from './settings';

const UNSUPPORTED: HistoryActions = {
  get: () => NO_HISTORY,
  copy: () => Promise.resolve(false),
  clear: () => {},
  setEnabled: () => {},
  requestAccess: () => Promise.resolve(),
  check: () => {},
};

/** Connects the monitor to Electron: saved switch, clipboard, sleep and lock, shutdown. */
export function startHistory(
  settings: SettingsFile,
  onChange: (history: HistorySnapshot) => void,
): HistoryActions & { readonly dispose: () => void } {
  if (process.platform !== 'darwin') return { ...UNSUPPORTED, dispose: () => {} };
  const history = new ClipboardHistory();
  const monitor = new ClipboardMonitor(openPasteboard(join(__dirname, 'native/pasteboard.node')), history, () =>
    onChange(monitor.snapshot()),
  );
  const pause = () => monitor.setPaused(true);
  const resume = () => monitor.setPaused(false);
  powerMonitor.on('suspend', pause);
  powerMonitor.on('lock-screen', pause);
  powerMonitor.on('resume', resume);
  powerMonitor.on('unlock-screen', resume);
  monitor.setEnabled(settings.read().clipboardHistory);

  return {
    get: () => monitor.snapshot(),
    copy: async (id) => {
      const text = history.textOf(id);
      if (text === null) return false;
      await clipboard.writeText(text);
      monitor.check();
      return true;
    },
    clear: () => monitor.clear(),
    setEnabled: (enabled) => {
      settings.update({ clipboardHistory: enabled });
      monitor.setEnabled(enabled);
    },
    requestAccess: async () => {
      if (monitor.requestAccess()) return;
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy');
    },
    check: () => monitor.check(),
    dispose: () => {
      monitor.dispose();
      powerMonitor.off('suspend', pause);
      powerMonitor.off('lock-screen', pause);
      powerMonitor.off('resume', resume);
      powerMonitor.off('unlock-screen', resume);
    },
  };
}
