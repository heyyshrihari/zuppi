import type { DesktopApi, HistorySnapshot } from '@voice/core';
import { IPC, hasWindowMaterial } from '@voice/core/desktop';
import { contextBridge, ipcRenderer } from 'electron';

function subscribe(channel: string, listener: () => void): () => void {
  // The event object must not reach the page.
  const handler = () => listener();
  ipcRenderer.on(channel, handler);
  return () => void ipcRenderer.removeListener(channel, handler);
}

const api: DesktopApi = {
  platform: process.platform as DesktopApi['platform'],
  hasMaterial: hasWindowMaterial(process.platform, process.getSystemVersion()),
  writeClipboard: (text) => ipcRenderer.invoke(IPC.writeClipboard, text) as Promise<void>,
  requestMicrophone: () => ipcRenderer.invoke(IPC.requestMicrophone) as Promise<boolean>,
  openMicrophoneSettings: () => ipcRenderer.invoke(IPC.openMicrophoneSettings) as Promise<void>,
  getShortcut: () => ipcRenderer.invoke(IPC.getShortcut) as ReturnType<DesktopApi['getShortcut']>,
  setShortcut: (accelerator) =>
    ipcRenderer.invoke(IPC.setShortcut, accelerator) as ReturnType<DesktopApi['setShortcut']>,
  setStopShortcut: (accelerator) =>
    ipcRenderer.invoke(IPC.setStopShortcut, accelerator) as ReturnType<DesktopApi['setStopShortcut']>,
  suggestShortcuts: () => ipcRenderer.invoke(IPC.suggestShortcuts) as ReturnType<DesktopApi['suggestShortcuts']>,
  suspendShortcut: (suspended) => ipcRenderer.invoke(IPC.suspendShortcut, suspended) as Promise<void>,
  setIndicator: (state) => ipcRenderer.send(IPC.setIndicator, state),
  showSetup: () => ipcRenderer.send(IPC.showSetup),
  setIndicatorLevel: (level) => ipcRenderer.send(IPC.setIndicatorLevel, level),
  getTheme: () => ipcRenderer.invoke(IPC.getTheme) as ReturnType<DesktopApi['getTheme']>,
  setTheme: (theme) => ipcRenderer.invoke(IPC.setTheme, theme) as Promise<void>,
  getAccentColor: () => ipcRenderer.invoke(IPC.getAccentColor) as Promise<string | null>,
  getHistory: () => ipcRenderer.invoke(IPC.getHistory) as Promise<HistorySnapshot>,
  onHistory: (listener) => {
    const handler = (_event: unknown, history: HistorySnapshot) => listener(history);
    ipcRenderer.on(IPC.historyChanged, handler);
    return () => void ipcRenderer.removeListener(IPC.historyChanged, handler);
  },
  copyFromHistory: (id) => ipcRenderer.invoke(IPC.copyFromHistory, id) as Promise<boolean>,
  clearHistory: () => ipcRenderer.invoke(IPC.clearHistory) as Promise<void>,
  setHistoryEnabled: (enabled) => ipcRenderer.invoke(IPC.setHistoryEnabled, enabled) as Promise<void>,
  requestClipboardAccess: () => ipcRenderer.invoke(IPC.requestClipboardAccess) as Promise<void>,
  getOpenAtLogin: () => ipcRenderer.invoke(IPC.getOpenAtLogin) as Promise<boolean | null>,
  setOpenAtLogin: (open) => ipcRenderer.invoke(IPC.setOpenAtLogin, open) as Promise<boolean | null>,
  onToggle: (listener) => subscribe(IPC.toggle, listener),
  onStop: (listener) => subscribe(IPC.stop, listener),
  onCancel: (listener) => subscribe(IPC.cancel, listener),
  onShowGuide: (listener) => subscribe(IPC.showGuide, listener),
};

contextBridge.exposeInMainWorld('desktop', api);
