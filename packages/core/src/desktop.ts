import type { HistorySnapshot } from './clipboard-history';

/** The contract between the Electron main process and the renderer. The preload script exposes exactly this. */

export const INDICATOR_STATES = ['idle', 'recording', 'processing', 'copied', 'no-speech', 'attention'] as const;
export type IndicatorState = (typeof INDICATOR_STATES)[number];

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
/** Until the user chooses. `public/theme.js` of the client repeats it, because it runs before any module. */
export const DEFAULT_THEME: Theme = 'dark';
export const isTheme = (value: unknown): value is Theme => (THEMES as readonly unknown[]).includes(value);

/** Why a shortcut does not work: another program holds it, or the operating system uses it itself. */
export type ShortcutProblem = 'taken' | 'system';

export interface ShortcutBinding {
  readonly accelerator: string;
  readonly problem: ShortcutProblem | null;
}

/** The shortcut that starts and stops, and the optional second one that only stops. */
export interface ShortcutStatus extends ShortcutBinding {
  readonly stop: ShortcutBinding | null;
}

export interface ShortcutChange extends ShortcutStatus {
  /** Why the requested shortcut was turned down; the status then describes the old one, which stays in use. */
  readonly refused: ShortcutProblem | null;
}

/** Mica exists since version 22H2 of Windows 11. Without a material, a transparent window would be black. */
export function hasWindowMaterial(platform: string, systemVersion: string): boolean {
  if (platform === 'darwin') return true;
  return platform === 'win32' && Number(systemVersion.split('.')[2]) >= 22_621;
}

export interface DesktopApi {
  readonly platform: 'darwin' | 'win32' | 'linux';
  /** Whether the system draws a material behind the page, which then has to be slightly transparent. */
  readonly hasMaterial: boolean;
  writeClipboard(text: string): Promise<void>;
  /** Asks the operating system for microphone access; resolves to whether it is granted. */
  requestMicrophone(): Promise<boolean>;
  openMicrophoneSettings(): Promise<void>;
  getShortcut(): Promise<ShortcutStatus>;
  /** Registers and saves a new shortcut. A shortcut that cannot be registered is not saved. */
  setShortcut(accelerator: string): Promise<ShortcutChange>;
  /** The same for the shortcut that only stops; null removes it, so that the first one does both. */
  setStopShortcut(accelerator: string | null): Promise<ShortcutChange>;
  /** Short shortcuts that nothing known uses. */
  suggestShortcuts(): Promise<readonly string[]>;
  /** Releases the shortcuts while the user records a new one, so that the keys reach the window. */
  suspendShortcut(suspended: boolean): Promise<void>;
  setIndicator(state: IndicatorState): void;
  /** Brings the window to the front, because the user has to do something in it. */
  showSetup(): void;
  /** The microphone level, 0 to 1, for the floating indicator. */
  setIndicatorLevel(level: number): void;
  getTheme(): Promise<Theme>;
  /** Applies the theme to the whole app, native parts included, and saves it. */
  setTheme(theme: Theme): Promise<void>;
  /** The accent color chosen in the system as `#rrggbb`, or null where there is none. */
  getAccentColor(): Promise<string | null>;
  getHistory(): Promise<HistorySnapshot>;
  onHistory(listener: (history: HistorySnapshot) => void): () => void;
  /** Puts an entry back on the clipboard. Resolves to whether it still existed. */
  copyFromHistory(id: number): Promise<boolean>;
  clearHistory(): Promise<void>;
  setHistoryEnabled(enabled: boolean): Promise<void>;
  /** Lets macOS ask for clipboard access, and opens System Settings if it stays off. */
  requestClipboardAccess(): Promise<void>;
  /** Whether the app opens when the user logs in; null where the app cannot control it. */
  getOpenAtLogin(): Promise<boolean | null>;
  /** Resolves to the setting that is in effect afterwards, which the system may decide. */
  setOpenAtLogin(open: boolean): Promise<boolean | null>;
  onToggle(listener: () => void): () => void;
  onStop(listener: () => void): () => void;
  onCancel(listener: () => void): () => void;
  /** The guide was chosen in a menu. */
  onShowGuide(listener: () => void): () => void;
}

export const IPC = {
  writeClipboard: 'clipboard:write',
  requestMicrophone: 'microphone:request',
  openMicrophoneSettings: 'microphone:open-settings',
  getShortcut: 'shortcut:get',
  setShortcut: 'shortcut:set',
  setStopShortcut: 'shortcut:set-stop',
  suggestShortcuts: 'shortcut:suggest',
  suspendShortcut: 'shortcut:suspend',
  setIndicator: 'indicator:set',
  setIndicatorLevel: 'indicator:set-level',
  showSetup: 'window:show-setup',
  getTheme: 'theme:get',
  setTheme: 'theme:set',
  getAccentColor: 'theme:accent-color',
  getHistory: 'history:get',
  historyChanged: 'history:changed',
  copyFromHistory: 'history:copy',
  clearHistory: 'history:clear',
  setHistoryEnabled: 'history:set-enabled',
  requestClipboardAccess: 'history:request-access',
  getOpenAtLogin: 'login:get',
  setOpenAtLogin: 'login:set',
  toggle: 'dictation:toggle',
  stop: 'dictation:stop',
  cancel: 'dictation:cancel',
  showGuide: 'guide:show',
} as const;

/** Two keys on macOS. On Windows and Linux, Alt with a letter opens menus. See "The shortcut" in docs/DESIGN.md. */
export const defaultShortcut = (platform: string): string =>
  platform === 'darwin' ? 'Alt+D' : 'CommandOrControl+Shift+Space';

/** Two-key shortcuts that neither macOS nor VS Code uses, and that no known app claims. */
export const SUGGESTED_SHORTCUTS: readonly string[] = ['Alt+D', 'Alt+G', 'Alt+V', 'Alt+X'];

/** Default system-wide shortcuts of widely used Mac apps. macOS does not reveal which app uses what, so this can only warn. */
const POPULAR_SHORTCUTS: Readonly<Record<string, readonly string[]>> = {
  'Alt+Space': ['ChatGPT', 'Raycast', 'Alfred', 'Superwhisper'],
  'Command+Shift+Space': ['1Password'],
};

/** Apps that use this shortcut unless their settings were changed. */
export function popularUsers(accelerator: string, platform: string): readonly string[] {
  if (platform !== 'darwin') return [];
  const parts = accelerator.replace('CommandOrControl', 'Command').split('+');
  const key = parts.pop()!;
  return (
    POPULAR_SHORTCUTS[
      [...parts.filter((part) => part !== 'Shift').sort(), ...parts.filter((part) => part === 'Shift'), key].join('+')
    ] ?? []
  );
}

export const MAX_CLIPBOARD_LENGTH = 1_000_000;

const MODIFIERS = ['Command', 'Control', 'CommandOrControl', 'Alt', 'Shift', 'Super'];
const KEY =
  /^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|num\d|Space|Return|Backspace|Delete|Insert|Up|Down|Left|Right|Home|End|PageUp|PageDown|[-=[\]\\;',./`])$/;

/** Whether two accelerators mean the same keys, whatever the order and names of the modifiers. */
export function sameShortcut(a: string, b: string, platform: string): boolean {
  const normalize = (accelerator: string) =>
    accelerator
      .replace('CommandOrControl', platform === 'darwin' ? 'Command' : 'Control')
      .split('+')
      .sort()
      .join('+');
  return normalize(a) === normalize(b);
}

/** Accepts any number of modifiers followed by one key; systems cannot register more than one. Shift alone is not enough: it would swallow ordinary typing. */
export function isValidAccelerator(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64) return false;
  const parts = value.split('+');
  const key = parts.pop();
  if (!key || !KEY.test(key) || new Set(parts).size !== parts.length) return false;
  if (!parts.every((part) => MODIFIERS.includes(part))) return false;
  return parts.some((part) => part !== 'Shift') || /^F\d+$/.test(key);
}
