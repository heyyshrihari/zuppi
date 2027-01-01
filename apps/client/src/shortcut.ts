import { type DesktopApi, type ShortcutStatus, isValidAccelerator } from '@voice/core';

const KEY_NAMES: Record<string, string> = {
  Space: 'Space',
  Enter: 'Return',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

type KeyPress = Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

function modifiersOf(event: KeyPress, platform: DesktopApi['platform']): string[] {
  return [
    event.metaKey && (platform === 'darwin' ? 'Command' : 'Super'),
    event.ctrlKey && 'Control',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
  ].filter((part): part is string => Boolean(part));
}

/** The Electron accelerator for a key press, or null while it is incomplete or unsuitable. */
export function acceleratorFrom(event: KeyPress, platform: DesktopApi['platform']): string | null {
  const key =
    KEY_NAMES[event.code] ??
    (/^Numpad\d$/.test(event.code) ? event.code.replace('Numpad', 'num') : undefined) ??
    /^(?:Key([A-Z])|Digit(\d)|(F\d+))$/.exec(event.code)?.slice(1).find(Boolean);
  const accelerator = [...modifiersOf(event, platform), key].join('+');
  return key && isValidAccelerator(accelerator) ? accelerator : null;
}

const MAC_SYMBOLS: Record<string, string> = {
  CommandOrControl: '⌘',
  Command: '⌘',
  Super: '⌘',
  Control: '⌃',
  Alt: '⌥',
  Shift: '⇧',
  Return: '↩',
  Backspace: '⌫',
  Delete: '⌦',
};
const PC_NAMES: Record<string, string> = { CommandOrControl: 'Ctrl', Control: 'Ctrl', Super: 'Win', Return: 'Enter' };
const ARROWS: Record<string, string> = { Up: '↑', Down: '↓', Left: '←', Right: '→' };

/** Apple's order for writing them. */
const MAC_ORDER = ['⌃', '⌥', '⇧', '⌘'];

/** The keys as they are printed on the keyboard. */
export function shortcutKeys(accelerator: string, platform: DesktopApi['platform']): string[] {
  const parts = accelerator.split('+');
  const key = parts.pop()!;
  return [...modifierKeys(parts, platform), keyName(key, platform)];
}

function keyName(part: string, platform: DesktopApi['platform']): string {
  const names = platform === 'darwin' ? MAC_SYMBOLS : PC_NAMES;
  return names[part] ?? ARROWS[part] ?? part.replace(/^num/, 'Num ');
}

function modifierKeys(modifiers: readonly string[], platform: DesktopApi['platform']): string[] {
  const keys = modifiers.map((part) => keyName(part, platform));
  return platform === 'darwin' ? keys.sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b)) : keys;
}

/** The modifiers held down right now, as they are printed on the keyboard. */
export const heldKeys = (event: KeyPress, platform: DesktopApi['platform']): string[] =>
  modifierKeys(modifiersOf(event, platform), platform);

/** Many Windows keyboards type characters such as @ with Ctrl and Alt, which is the same as their AltGr key. */
export function mayTypeCharacters(accelerator: string, platform: DesktopApi['platform']): boolean {
  const parts = accelerator.replace('CommandOrControl', 'Control').split('+');
  return platform === 'win32' && parts.includes('Control') && parts.includes('Alt') && parts.at(-1)!.length === 1;
}

export function formatAccelerator(accelerator: string, platform: DesktopApi['platform']): string {
  return shortcutKeys(accelerator, platform).join(platform === 'darwin' ? ' ' : '+');
}

/** The keys that stop a recording. The first shortcut always does, so it stands in if the second one cannot work. */
export function stopKeysOf({ accelerator, stop }: ShortcutStatus, platform: DesktopApi['platform']): string[] {
  return shortcutKeys(stop && !stop.problem ? stop.accelerator : accelerator, platform);
}

/** The main modifier. Browsers do not say which system they run on in one reliable way, but all name a Mac. */
export function controlKey(platform: DesktopApi['platform'] | null): string {
  const isMac = platform ? platform === 'darwin' : /Mac|iPhone|iPad/.test(navigator.userAgent);
  return isMac ? '⌘' : 'Ctrl';
}
