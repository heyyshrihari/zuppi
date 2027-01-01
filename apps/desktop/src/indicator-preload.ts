import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('indicator', {
  onState: (listener: (state: unknown) => void) => {
    ipcRenderer.on('indicator:state', (_event, state: unknown) => listener(state));
  },
  /** Reports the size of the capsule. Resolves to whether the system draws glass behind it. */
  setSize: (width: number, height: number) => ipcRenderer.invoke('indicator:size', width, height) as Promise<boolean>,
  onLevel: (listener: (level: unknown) => void) => {
    ipcRenderer.on('indicator:level', (_event, level: unknown) => listener(level));
  },
});
