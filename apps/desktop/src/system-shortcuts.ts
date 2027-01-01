import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * Asks macOS for the shortcuts it uses itself, such as Command+Space for Spotlight, as [key code, modifiers] pairs.
 * It needs no permission. There is no such list of the shortcuts of other apps.
 */
const SCRIPT = `
ObjC.import('Carbon');
ObjC.bindFunction('CopySymbolicHotKeys', ['int', ['void **']]);
const ref = Ref();
$.CopySymbolicHotKeys(ref);
const list = ObjC.deepUnwrap(ObjC.castRefToObject(ref[0]));
JSON.stringify(list.filter((k) => k.kHISymbolicHotKeyEnabled).map((k) => [k.kHISymbolicHotKeyCode, k.kHISymbolicHotKeyModifiers]));
`;

/** Bits of Carbon's modifier mask. Its other bits, such as fn for the arrow keys, do not tell shortcuts apart. */
const MODIFIERS: Record<string, number> = {
  Command: 0x100,
  CommandOrControl: 0x100,
  Super: 0x100,
  Shift: 0x200,
  Alt: 0x800,
  Control: 0x1000,
};
const MODIFIER_MASK = 0x1b00;

/** Positions on the keyboard, named after the US layout, which the shortcut field uses as well. */
const KEY_CODES: Record<string, number> = Object.fromEntries([
  ...[...'ASDFHGZXCV'].map((key, code) => [key, code] as const),
  ...[...'BQWERYT123465=97-80]OU[IP'].map((key, index) => [key, 11 + index] as const),
  ...Object.entries({ L: 37, J: 38, "'": 39, K: 40, ';': 41, '\\': 42, ',': 43, '/': 44, N: 45, M: 46, '.': 47 }),
  ...Object.entries({ Return: 36, Backspace: 51, Delete: 117 }),
  ...[82, 83, 84, 85, 86, 87, 88, 89, 91, 92].map((code, digit) => [`num${digit}`, code] as const),
  ...Object.entries({ Space: 49, '`': 50, Home: 115, PageUp: 116, End: 119, PageDown: 121 }),
  ...Object.entries({ Left: 123, Right: 124, Down: 125, Up: 126 }),
  ...[122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90].map(
    (code, index) => [`F${index + 1}`, code] as const,
  ),
]);

/** Identifies a shortcut the way macOS does; null for a key without a known position. */
export function carbonShortcut(accelerator: string): string | null {
  const parts = accelerator.split('+');
  const code = KEY_CODES[parts.pop()!];
  if (code === undefined) return null;
  return `${code}:${parts.reduce((mask, part) => mask | (MODIFIERS[part] ?? 0), 0)}`;
}

export function parseSystemShortcuts(output: string): Set<string> {
  const pairs = JSON.parse(output) as [number, number][];
  return new Set(pairs.map(([code, modifiers]) => `${code}:${modifiers & MODIFIER_MASK}`));
}

/**
 * Windows keeps everything with its own key for itself, and F12 for debuggers.
 * See https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey.
 */
export function isReservedOnWindows(accelerator: string): boolean {
  return accelerator === 'F12' || /\b(?:Super|Command)\b/.test(accelerator);
}

/** Reads the current list each time, because it can change in System Settings. If that fails, nothing is reported. */
export async function isSystemShortcut(accelerator: string): Promise<boolean> {
  if (process.platform === 'win32') return isReservedOnWindows(accelerator);
  if (process.platform !== 'darwin') return false;
  const shortcut = carbonShortcut(accelerator);
  if (!shortcut) return false;
  try {
    const { stdout } = await promisify(execFile)('/usr/bin/osascript', ['-l', 'JavaScript', '-e', SCRIPT], {
      timeout: 3000,
    });
    return parseSystemShortcuts(stdout).has(shortcut);
  } catch {
    return false;
  }
}
