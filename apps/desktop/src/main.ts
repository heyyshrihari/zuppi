import { join } from 'node:path';
import { APP_NAME, BRANDING, IPC, LINUX_NAME } from '@voice/core';
import {
  type BrowserWindow,
  Menu,
  app,
  globalShortcut,
  nativeTheme,
  powerMonitor,
  powerSaveBlocker,
  session,
} from 'electron';
import { startHistory } from './history-service';
import { registerIpc } from './ipc';
import { pageUrl } from './origin';
import { restrictPermissions } from './permissions';
import { RecordingPower } from './power';
import { registerScheme, serveBundledFiles } from './protocol';
import { SettingsFile } from './settings';
import { ShortcutManager } from './shortcut';
import { isSystemShortcut } from './system-shortcuts';
import { AppTray } from './tray';
import { IndicatorWindow, createMainWindow } from './windows';

app.setName(APP_NAME);
// Named after the stable id, so that renaming the app keeps settings and the downloaded model.
app.setPath(
  'userData',
  app.commandLine.getSwitchValue('user-data-dir') || join(app.getPath('appData'), BRANDING.appId),
);
// Windows groups notifications and the taskbar by this id.
if (process.platform === 'win32') app.setAppUserModelId(BRANDING.appId);
// Wayland hands out global shortcuts by the name of the app's desktop file.
if (process.platform === 'linux') app.setDesktopName(`${LINUX_NAME}.desktop`);
registerScheme();

const RELOAD_DELAY_MS = 500;
const QUIT_TIMEOUT_MS = 3000;

let mainWindow: BrowserWindow | null = null;
let quitting = false;

function showMainWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

const send = (channel: string) => mainWindow?.webContents.send(channel);

function showGuide(): void {
  showMainWindow();
  send(IPC.showGuide);
}

async function start(): Promise<void> {
  serveBundledFiles(session.defaultSession);
  restrictPermissions(session.defaultSession);
  // Other systems would show the menu inside the window. Copying with the keyboard works there without one.
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([
          { role: 'appMenu' },
          { role: 'editMenu' },
          { role: 'windowMenu' },
          { role: 'help', submenu: [{ label: `${APP_NAME} Guide`, accelerator: 'Command+/', click: showGuide }] },
        ])
      : null,
  );

  const settings = new SettingsFile(join(app.getPath('userData'), 'settings.json'));
  // Before any window exists, so that nothing flashes in the wrong theme.
  nativeTheme.themeSource = settings.read().theme;
  const window = createMainWindow();
  mainWindow = window;
  const indicator = new IndicatorWindow(() => !window.isDestroyed() && window.isFocused());
  const toggle = () => send(IPC.toggle);
  const shortcut = new ShortcutManager(globalShortcut, settings, isSystemShortcut, (role) =>
    role === 'start' ? toggle() : send(IPC.stop),
  );
  const power = new RecordingPower(powerSaveBlocker, powerMonitor, () => send(IPC.stop));
  const setRecording = (recording: boolean) => {
    shortcut.setRecording(recording);
    power.setRecording(recording);
  };
  let tray: AppTray | null = null;
  const history = startHistory(settings, (snapshot) => {
    if (!window.isDestroyed()) window.webContents.send(IPC.historyChanged, snapshot);
    tray?.setHistory(snapshot);
  });
  tray = new AppTray({
    show: showMainWindow,
    showGuide,
    toggle,
    cancel: () => send(IPC.cancel),
    quit: () => app.quit(),
    copy: (id) => void history.copy(id),
    clearHistory: history.clear,
  });
  tray.setHistory(history.get());

  registerIpc({
    contents: () => mainWindow?.webContents ?? null,
    shortcut,
    theme: {
      get: () => settings.read().theme,
      set: (theme) => {
        nativeTheme.themeSource = theme;
        settings.update({ theme });
      },
    },
    history,
    onSetupNeeded: showMainWindow,
    onIndicatorLevel: (level) => indicator.setLevel(level),
    onIndicator: (state) => {
      indicator.set(state);
      setRecording(state === 'recording');
      tray?.update(state);
    },
  });

  // Opened by the system at login: stay in the background, ready for the shortcut.
  const openedAtLogin = process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin;
  if (!openedAtLogin) window.once('ready-to-show', () => window.show());
  window.on('focus', () => indicator.refresh());
  window.on('blur', () => indicator.refresh());
  // Closing keeps the app in the background, ready for the shortcut.
  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    window.hide();
  });
  window.on('closed', () => (mainWindow = null));
  app.once('before-quit', () => {
    history.dispose();
    indicator.destroy();
  });
  window.webContents.on('render-process-gone', (_event, { reason }) => {
    if (quitting) {
      window.destroy();
      return;
    }
    console.error(`The renderer ended (${reason}); reloading`);
    indicator.set('idle');
    setRecording(false);
    tray?.update('idle');
    // When the whole app is being stopped, its page can die first. Reloading right away would cancel the quit.
    setTimeout(() => {
      if (!quitting && !window.isDestroyed()) window.webContents.reload();
    }, RELOAD_DELAY_MS);
  });

  shortcut.enable();
  const loaded = window.loadURL(pageUrl('index.html')).catch((error: NodeJS.ErrnoException) => {
    // Another load, such as a reload, took over. That is no reason to quit.
    if (error.code !== 'ERR_ABORTED') throw error;
  });
  await Promise.all([loaded, indicator.load()]);
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', showMainWindow);
  app.on('activate', showMainWindow);
  app.on('before-quit', () => {
    quitting = true;
    // A window whose page has died would wait for it forever.
    if (mainWindow?.webContents.isCrashed()) mainWindow.destroy();
    // Nothing is left to save, so a stuck window must not keep the app, or a system shutdown, waiting.
    setTimeout(() => app.exit(0), QUIT_TIMEOUT_MS).unref();
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  // Stay in the tray without windows.
  app.on('window-all-closed', () => quitting && app.quit());
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      console.error('The app could not start:', error);
      app.exit(1);
    });
} else {
  app.quit();
}
