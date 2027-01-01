import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize, sep } from 'node:path';
import { SUGGESTED_SHORTCUTS, defaultShortcut, isValidAccelerator, popularUsers, sameShortcut } from '@voice/core';
import { describe, expect, it, vi } from 'vitest';
import { resolveBundledFile } from '../src/files';
import { SettingsFile } from '../src/settings';
import { ShortcutManager } from '../src/shortcut';
import { carbonShortcut, isReservedOnWindows, parseSystemShortcuts } from '../src/system-shortcuts';

const DEFAULT_SHORTCUT = defaultShortcut(process.platform);

describe('bundled files', () => {
  // Windows writes it with backslashes.
  const root = normalize('/app');

  it('serves known files and nothing outside the bundle', () => {
    expect(resolveBundledFile(root, 'app://bundle/assets/a.wasm')).toEqual({
      path: join(root, 'assets', 'a.wasm'),
      mimeType: 'application/wasm',
    });
    for (const path of [
      '../secret.js',
      '%2e%2e/secret.js',
      '..%2fsecret.js',
      '%2e%2e%2fsecret.js',
      'a%00.js',
      '%',
      'x.map',
      '',
    ]) {
      const file = resolveBundledFile(root, `app://bundle/${path}`);
      expect(file === null || file.path.startsWith(root + sep)).toBe(true);
    }
    for (const path of ['..%2fsecret.js', '..%5c..%5csecret.js', 'assets%2f..%2f..%2fsecret.js']) {
      const file = resolveBundledFile(root, `app://bundle/${path}`);
      // Elsewhere a backslash is a part of the name, not a way out.
      expect(file === null || (sep === '/' && path.includes('%5c'))).toBe(true);
    }
  });
});

describe('SettingsFile', () => {
  it('round-trips and survives damaged files', () => {
    const directory = mkdtempSync(join(tmpdir(), 'settings-'));
    const path = join(directory, 'settings.json');
    const settings = new SettingsFile(path);
    expect(settings.read().shortcut).toBe(DEFAULT_SHORTCUT);
    settings.update({ theme: 'light' });
    // An untouched default is not written down, so a later version can improve it.
    expect(readFileSync(path, 'utf8')).not.toContain('shortcut');
    settings.update({ shortcut: 'Alt+E' });
    expect(settings.read()).toEqual({ shortcut: 'Alt+E', stopShortcut: null, theme: 'light', clipboardHistory: true });
    settings.update({ stopShortcut: 'Alt+S' });
    expect(settings.read().stopShortcut).toBe('Alt+S');
    settings.update({ stopShortcut: null });
    expect(settings.read().stopShortcut).toBeNull();
    expect(readdirSync(directory)).toEqual(['settings.json']);
    for (const content of ['{"shortc', 'null', '{"shortcut":"A","stopShortcut":"S","theme":"pink"}']) {
      writeFileSync(path, content);
      expect(settings.read()).toEqual({
        shortcut: DEFAULT_SHORTCUT,
        stopShortcut: null,
        theme: 'dark',
        clipboardHistory: true,
      });
    }
  });
});

interface Options {
  taken?: string[];
  system?: string[];
  stop?: string;
  alwaysHoldStop?: boolean;
}
function setup({ taken = [], system = [], stop, alwaysHoldStop = false }: Options = {}) {
  const active = new Map<string, () => void>();
  const onPress = vi.fn();
  const update = vi.fn();
  const manager = new ShortcutManager(
    {
      register: (accelerator, callback) => !taken.includes(accelerator) && Boolean(active.set(accelerator, callback)),
      unregister: (accelerator) => void active.delete(accelerator),
    },
    {
      read: () => ({ shortcut: 'Alt+D', stopShortcut: stop ?? null, theme: 'system', clipboardHistory: true }),
      update,
    },
    async (accelerator) => system.includes(accelerator),
    onPress,
    alwaysHoldStop,
  );
  return { manager, active, update, onPress };
}

describe('ShortcutManager', () => {
  it('replaces and saves the shortcut', async () => {
    const { manager, active, update } = setup();
    manager.enable();
    expect(await manager.change('Alt+E')).toEqual({ accelerator: 'Alt+E', problem: null, stop: null, refused: null });
    expect([...active.keys()]).toEqual(['Alt+E']);
    expect(update).toHaveBeenCalledWith({ shortcut: 'Alt+E' });
  });

  it.each([
    ['another app', { taken: ['Alt+E'] }, 'taken'],
    ['the system', { system: ['Alt+E'] }, 'system'],
  ] as [string, { taken?: string[]; system?: string[] }, string][])(
    'keeps the old shortcut when %s uses the new one',
    async (_, used, refused) => {
      const { manager, active, update } = setup(used);
      manager.enable();
      manager.suspend(true);
      expect(await manager.change('Alt+E')).toEqual({ accelerator: 'Alt+D', problem: null, stop: null, refused });
      expect([...active.keys()]).toEqual(['Alt+D']);
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('reports conflicts at start', async () => {
    for (const problem of ['taken', 'system'] as const) {
      const { manager } = setup({ [problem]: ['Alt+D'] });
      manager.enable();
      expect((await manager.status()).problem).toBe(problem);
    }
  });

  it.runIf(process.platform === 'darwin')('suggests only free shortcuts other than the current one', async () => {
    expect(await setup({ system: ['Alt+G'] }).manager.suggest()).toEqual(['Alt+V', 'Alt+X']);
  });

  it('releases the keys while suspended', async () => {
    const { manager, active } = setup();
    manager.enable();
    manager.suspend(true);
    expect(active.size).toBe(0);
    manager.suspend(false);
    expect([...active.keys()]).toEqual(['Alt+D']);
    manager.suspend(true);
    await manager.change('Alt+F');
    manager.suspend(false);
    expect([...active.keys()]).toEqual(['Alt+F']);
  });
});

describe('the optional stop shortcut', () => {
  const binding = (accelerator: string) => ({ accelerator, problem: null });

  it('is taken from other apps only while recording', () => {
    const { manager, active, onPress } = setup({ stop: 'Alt+S' });
    manager.enable();
    expect([...active.keys()]).toEqual(['Alt+D']);
    manager.setRecording(true);
    expect([...active.keys()]).toEqual(['Alt+D', 'Alt+S']);
    active.get('Alt+S')!();
    expect(onPress).toHaveBeenLastCalledWith('stop');
    // The first shortcut keeps working as well.
    active.get('Alt+D')!();
    expect(onPress).toHaveBeenLastCalledWith('start');
    manager.setRecording(false);
    expect([...active.keys()]).toEqual(['Alt+D']);
  });

  it('stays registered on Linux, where the desktop may ask the user at every registration', () => {
    const { manager, active } = setup({ stop: 'Alt+S', alwaysHoldStop: true });
    manager.enable();
    manager.setRecording(true);
    manager.setRecording(false);
    expect([...active.keys()]).toEqual(['Alt+D', 'Alt+S']);
    manager.suspend(true);
    expect(active.size).toBe(0);
  });

  it('is saved, replaced and removed, also during a recording', async () => {
    const { manager, active, update } = setup();
    manager.enable();
    expect(await manager.changeStop('Alt+S')).toMatchObject({ stop: binding('Alt+S'), refused: null });
    expect(update).toHaveBeenLastCalledWith({ stopShortcut: 'Alt+S' });
    manager.setRecording(true);
    expect(await manager.changeStop('Alt+X')).toMatchObject({ stop: binding('Alt+X'), refused: null });
    expect([...active.keys()]).toEqual(['Alt+D', 'Alt+X']);
    expect(await manager.changeStop(null)).toMatchObject({ stop: null, refused: null });
    expect(update).toHaveBeenLastCalledWith({ stopShortcut: null });
    expect([...active.keys()]).toEqual(['Alt+D']);
  });

  it('is never the same as the first one', async () => {
    const { manager, active, update } = setup({ stop: 'Alt+S' });
    manager.enable();
    manager.setRecording(true);
    expect(await manager.change('Alt+S')).toMatchObject({ accelerator: 'Alt+S', stop: null, refused: null });
    expect(update).toHaveBeenCalledWith({ shortcut: 'Alt+S', stopShortcut: null });
    expect([...active.keys()]).toEqual(['Alt+S']);
    expect(await manager.changeStop('Alt+S')).toMatchObject({ stop: null, refused: null });
    expect([...active.keys()]).toEqual(['Alt+S']);
    expect((await setup({ stop: 'Alt+D' }).manager.status()).stop).toBeNull();
  });

  it.each(['taken', 'system'] as const)('keeps the old one when the new one is refused: %s', async (refused) => {
    const { manager, active, update } = setup({ stop: 'Alt+S', [refused]: ['Alt+X'] });
    manager.enable();
    manager.suspend(true);
    expect(await manager.changeStop('Alt+X')).toEqual({ ...binding('Alt+D'), stop: binding('Alt+S'), refused });
    expect(update).not.toHaveBeenCalled();
    manager.setRecording(true);
    expect([...active.keys()]).toEqual(['Alt+D', 'Alt+S']);
  });

  it('keeps both when a new first one is refused', async () => {
    const { manager, active } = setup({ stop: 'Alt+S', taken: ['Alt+X'] });
    manager.enable();
    manager.setRecording(true);
    expect(await manager.change('Alt+X')).toEqual({
      ...binding('Alt+D'),
      stop: binding('Alt+S'),
      refused: 'taken',
    });
    expect([...active.keys()].sort()).toEqual(['Alt+D', 'Alt+S']);
  });

  it('reports at start that another app holds it', async () => {
    const { manager, active } = setup({ stop: 'Alt+S', taken: ['Alt+S'] });
    expect(manager.enable()).toBe(true);
    expect(await manager.status()).toEqual({
      ...binding('Alt+D'),
      stop: { accelerator: 'Alt+S', problem: 'taken' },
    });
    expect([...active.keys()]).toEqual(['Alt+D']);
  });
});

describe('known shortcuts', () => {
  it('recognizes the same keys under different names', () => {
    expect(sameShortcut('CommandOrControl+Shift+Space', 'Shift+Control+Space', 'win32')).toBe(true);
    expect(sameShortcut('CommandOrControl+Shift+Space', 'Command+Shift+Space', 'darwin')).toBe(true);
    expect(sameShortcut('CommandOrControl+Shift+Space', 'Control+Shift+Space', 'darwin')).toBe(false);
  });

  it('finds the shortcuts of macOS, whatever extra modifier bits it reports', () => {
    const list = parseSystemShortcuts('[[49,256],[125,135168]]');
    expect(list.has(carbonShortcut('CommandOrControl+Space')!)).toBe(true);
    expect(list.has(carbonShortcut('Control+Down')!)).toBe(true);
    expect(list.has(carbonShortcut('Alt+Space')!)).toBe(false);
    expect(list.has(carbonShortcut('Command+Shift+Space')!)).toBe(false);
  });

  it('knows the position of every key that can be chosen', () => {
    // Checked against Carbon's kVK_ANSI constants.
    const codes = { A: 0, G: 5, V: 9, B: 11, T: 17, '6': 22, '5': 23, '0': 29, P: 35, L: 37, M: 46, F5: 96 };
    for (const [key, code] of Object.entries(codes)) expect(carbonShortcut(`Alt+${key}`)).toBe(`${code}:2048`);
    const keys = [
      ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-=[]\\;',./`",
      ...Array.from({ length: 20 }, (_, n) => `F${n + 1}`),
      ...Array.from({ length: 10 }, (_, n) => `num${n}`),
      ...['Space', 'Return', 'Backspace', 'Delete', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown'],
    ];
    for (const key of keys) {
      expect(isValidAccelerator(`Alt+${key}`)).toBe(true);
      expect(carbonShortcut(`Alt+${key}`)).not.toBeNull();
    }
    expect(new Set(keys.map((key) => carbonShortcut(`Alt+${key}`))).size).toBe(keys.length);
  });

  it('accepts any number of modifiers, but never a key that is needed for typing', () => {
    for (const shortcut of ['Alt+Return', 'Control+Alt+K', 'Control+Alt+Shift+Command+K', 'F6', 'Control+num5']) {
      expect(isValidAccelerator(shortcut)).toBe(true);
    }
    for (const shortcut of [
      'K',
      'Return',
      'Shift+K',
      'Backspace',
      'num5',
      'Alt',
      'Alt+Alt+K',
      'Alt+J+K',
      'Alt+Escape',
    ]) {
      expect(isValidAccelerator(shortcut)).toBe(false);
    }
  });

  it('knows what Windows keeps for itself', () => {
    for (const shortcut of ['F12', 'Super+K', 'Super+Shift+Space']) expect(isReservedOnWindows(shortcut)).toBe(true);
    for (const shortcut of ['F11', 'Alt+F12', 'CommandOrControl+Shift+Space']) {
      expect(isReservedOnWindows(shortcut)).toBe(false);
    }
  });

  it('warns about popular apps, in any order of the modifiers', () => {
    expect(popularUsers('Alt+Space', 'darwin')).toContain('Raycast');
    expect(popularUsers('CommandOrControl+Shift+Space', 'darwin')).toContain('1Password');
    expect(popularUsers('Shift+Command+Space', 'darwin')).toContain('1Password');
    for (const accelerator of SUGGESTED_SHORTCUTS) {
      expect(isValidAccelerator(accelerator)).toBe(true);
      expect(popularUsers(accelerator, 'darwin')).toEqual([]);
    }
  });
});
