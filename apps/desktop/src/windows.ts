import { join } from 'node:path';
import { APP_NAME, type IndicatorState, hasWindowMaterial } from '@voice/core';
import {
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  type WebPreferences,
  nativeTheme,
  screen,
} from 'electron';
import { placeGlass } from './glass';
import { isAppUrl, pageUrl } from './origin';

const SECURE: WebPreferences = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  spellcheck: false,
};

/** The app has a fixed set of local pages: nothing may navigate away or open windows. */
function lockDown(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => {
    if (!isAppUrl(event.url)) event.preventDefault();
  });
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
}

/**
 * The system's own material behind the page, which is slightly transparent. The system makes it opaque if the user
 * reduces transparency. Linux has none.
 */
const backdrop = (): BrowserWindowConstructorOptions => {
  if (!hasWindowMaterial(process.platform, process.getSystemVersion())) {
    return { backgroundColor: nativeTheme.shouldUseDarkColors ? '#161719' : '#fbfbfc' };
  }
  return process.platform === 'darwin'
    ? { vibrancy: 'under-window', visualEffectState: 'followWindow', backgroundColor: '#00000000' }
    : { backgroundMaterial: 'mica', backgroundColor: '#00000000' };
};

export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    title: APP_NAME,
    width: 480,
    height: 600,
    minWidth: 380,
    minHeight: 460,
    show: false,
    fullscreenable: false,
    ...backdrop(),
    ...(process.platform === 'linux' ? { icon: join(__dirname, 'icons/tray.png') } : {}),
    // The page draws the title bar; the system still draws the window buttons.
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } } : {}),
    webPreferences: {
      ...SECURE,
      preload: join(__dirname, 'preload.cjs'),
      // Dictation runs in this window's page, also while the window is hidden.
      backgroundThrottling: false,
      // The global shortcut is not a user gesture for the page, but has to start audio capture.
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  lockDown(window);
  return window;
}

const INDICATOR_SIZE = { width: 280, height: 72 };
const HIDE_AFTER_MS: Partial<Record<IndicatorState, number>> = { copied: 1600, 'no-speech': 2200, attention: 3000 };

/** The small floating status. It never takes focus or clicks, so the user's app stays active. */
export class IndicatorWindow {
  readonly #window: BrowserWindow;
  readonly #isAppFocused: () => boolean;
  #state: IndicatorState = 'idle';
  #timer: NodeJS.Timeout | undefined;

  constructor(isAppFocused: () => boolean) {
    this.#isAppFocused = isAppFocused;
    this.#window = new BrowserWindow({
      ...INDICATOR_SIZE,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      title: APP_NAME,
      show: false,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      webPreferences: { ...SECURE, preload: join(__dirname, 'indicator-preload.cjs'), backgroundThrottling: false },
    });
    lockDown(this.#window);
    // The glass has to follow the size of the capsule that the page draws.
    this.#window.webContents.ipc.handle('indicator:size', (_event, width: unknown, height: unknown) => {
      if (typeof width !== 'number' || typeof height !== 'number') return false;
      return placeGlass(this.#window, INDICATOR_SIZE, { width, height });
    });
    this.#window.setIgnoreMouseEvents(true);
    this.#window.setAlwaysOnTop(true, 'screen-saver');
    // Without skipTransformProcessType macOS would briefly hide the app and its Dock icon.
    this.#window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  }

  load(): Promise<void> {
    return this.#window.loadURL(pageUrl('indicator.html'));
  }

  set(state: IndicatorState): void {
    // While quitting, the page's last message can arrive after this window is gone.
    if (this.#window.isDestroyed()) return;
    clearTimeout(this.#timer);
    this.#state = state;
    this.#window.webContents.send('indicator:state', state);
    this.refresh();
    const delay = HIDE_AFTER_MS[state];
    if (delay) this.#timer = setTimeout(() => this.set('idle'), delay);
  }

  setLevel(level: number): void {
    if (!this.#window.isDestroyed() && this.#window.isVisible())
      this.#window.webContents.send('indicator:level', level);
  }

  /** The main window shows the same state, so the indicator is needed only when another app is in front. */
  refresh(): void {
    if (this.#window.isDestroyed()) return;
    if (this.#state === 'idle' || this.#isAppFocused()) {
      this.#window.hide();
      return;
    }
    if (this.#window.isVisible()) return;
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    this.#window.setPosition(
      Math.round(workArea.x + (workArea.width - INDICATOR_SIZE.width) / 2),
      Math.round(workArea.y + workArea.height - INDICATOR_SIZE.height - 8),
    );
    this.#window.showInactive();
  }

  destroy(): void {
    clearTimeout(this.#timer);
    if (!this.#window.isDestroyed()) this.#window.destroy();
  }
}
