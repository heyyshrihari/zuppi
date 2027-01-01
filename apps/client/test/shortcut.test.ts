import { describe, expect, it } from 'vitest';
import { acceleratorFrom, heldKeys, mayTypeCharacters, shortcutKeys } from '../src/shortcut';

const press = (code: string, ...modifiers: ('ctrl' | 'alt' | 'shift' | 'meta')[]) => ({
  code,
  ctrlKey: modifiers.includes('ctrl'),
  altKey: modifiers.includes('alt'),
  shiftKey: modifiers.includes('shift'),
  metaKey: modifiers.includes('meta'),
});

describe('choosing a shortcut', () => {
  it('takes two keys, or as many modifiers as the user holds', () => {
    expect(acceleratorFrom(press('KeyD', 'alt'), 'darwin')).toBe('Alt+D');
    expect(acceleratorFrom(press('Enter', 'alt'), 'darwin')).toBe('Alt+Return');
    expect(acceleratorFrom(press('KeyK', 'ctrl', 'alt', 'shift', 'meta'), 'darwin')).toBe(
      'Command+Control+Alt+Shift+K',
    );
    expect(acceleratorFrom(press('Numpad5', 'ctrl', 'alt'), 'win32')).toBe('Control+Alt+num5');
  });

  it('waits while only modifiers are held, and refuses keys that are needed for typing', () => {
    expect(acceleratorFrom(press('AltLeft', 'alt'), 'darwin')).toBeNull();
    expect(heldKeys(press('ShiftLeft', 'meta', 'shift', 'ctrl'), 'darwin')).toEqual(['⌃', '⇧', '⌘']);
    for (const code of ['KeyK', 'Enter', 'Space', 'Numpad5']) {
      expect(acceleratorFrom(press(code), 'darwin')).toBeNull();
      expect(acceleratorFrom(press(code, 'shift'), 'darwin')).toBeNull();
    }
  });

  it('writes the keys as they are on the keyboard, in the order of the system', () => {
    expect(shortcutKeys('Command+Shift+Alt+Control+Return', 'darwin')).toEqual(['⌃', '⌥', '⇧', '⌘', '↩']);
    expect(shortcutKeys('CommandOrControl+Alt+Return', 'win32')).toEqual(['Ctrl', 'Alt', 'Enter']);
    expect(shortcutKeys('Alt+num5', 'linux')).toEqual(['Alt', 'Num 5']);
    expect(shortcutKeys('Alt+Up', 'darwin')).toEqual(['⌥', '↑']);
  });

  it('warns about AltGr on Windows only', () => {
    expect(mayTypeCharacters('Control+Alt+Q', 'win32')).toBe(true);
    expect(mayTypeCharacters('Control+Alt+F5', 'win32')).toBe(false);
    expect(mayTypeCharacters('Control+Shift+Q', 'win32')).toBe(false);
    expect(mayTypeCharacters('Control+Alt+Q', 'darwin')).toBe(false);
  });
});
