import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, type Page, _electron, expect, test } from '@playwright/test';

const root = join(import.meta.dirname, '..');
const SPOKEN = /please send the updated project report to the marketing team before friday/i;
const profile = mkdtempSync(join(tmpdir(), 'desktop-e2e-'));
let app: ElectronApplication;
let page: Page;

async function launch(): Promise<void> {
  app = await _electron.launch({
    cwd: join(root, 'apps/desktop'),
    // Playwright would otherwise pretend that the system is always light.
    colorScheme: null,
    args: [
      '.',
      `--user-data-dir=${profile}`,
      // Only so that Chromium can read the audio file below. The app itself keeps its sandbox.
      '--no-sandbox',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${join(root, '.fixtures/microphone.wav')}`,
    ],
  });
  await expect.poll(() => app.windows().some((window) => window.url().endsWith('index.html'))).toBe(true);
  page = app.windows().find((window) => window.url().endsWith('index.html'))!;
  // The address is known before the page is there, and reloading too early would interrupt the first load.
  await page.waitForLoadState();
}

/** Does what the global shortcut does. The test cannot press keys outside the app. */
const toggle = () =>
  app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'));
    window!.webContents.send('dictation:toggle');
  });
const setMainWindow = (action: 'close' | 'hide' | 'minimize' | 'show') =>
  app.evaluate(({ BrowserWindow }, name) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!;
    window[name]();
  }, action);
const indicator = () =>
  app.evaluate(async ({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('indicator.html'))!;
    const text = (await window.webContents.executeJavaScript('document.body.innerText')) as string;
    return { visible: window.isVisible(), focused: window.isFocused(), focusable: window.isFocusable(), text };
  });
/** Counts how often this app takes the focus. Which other app is in front is the user's business. */
const watchActivation = () =>
  app.evaluate(({ app: electronApp }) => {
    const counter = { activations: 0 };
    electronApp.on('did-become-active', () => counter.activations++);
    electronApp.on('browser-window-focus', () => counter.activations++);
    Object.assign(globalThis, { counter });
  });
const activations = () =>
  app.evaluate(() => (globalThis as unknown as { counter: { activations: number } }).counter.activations);

/** Two keys on macOS. */
const DEFAULT = process.platform === 'darwin' ? 'Alt+D' : 'CommandOrControl+Shift+Space';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await launch();
  // Keep a full copy of the user's clipboard, inside the app's process.
  await app.evaluate(async ({ clipboard, ClipboardItem }) => {
    const items = await clipboard.read();
    const copies = await Promise.all(
      // An empty clipboard is one item without types.
      items
        .filter((item) => item.types.length > 0)
        .map(async (item) => {
          const entries = await Promise.all(item.types.map(async (type) => [type, await item.getType(type)] as const));
          return new ClipboardItem(Object.fromEntries(entries));
        }),
    );
    Object.assign(globalThis, { savedClipboard: copies });
  });
});
const restoreClipboard = () =>
  app.evaluate(async ({ clipboard }) => {
    const { savedClipboard } = globalThis as unknown as { savedClipboard?: Electron.ClipboardItem[] };
    if (savedClipboard?.length) await clipboard.write(savedClipboard);
  });
test.afterAll(async () => {
  await app.close();
  rmSync(profile, { recursive: true, force: true });
});

test('is locked down', async () => {
  expect(
    await page.evaluate(() => [typeof window.require, typeof window.process, Object.keys(window.desktop!).sort()]),
  ).toEqual([
    'undefined',
    'undefined',
    [
      'clearHistory',
      'copyFromHistory',
      'getAccentColor',
      'getHistory',
      'getOpenAtLogin',
      'getShortcut',
      'getTheme',
      'hasMaterial',
      'onCancel',
      'onHistory',
      'onShowGuide',
      'onStop',
      'onToggle',
      'openMicrophoneSettings',
      'platform',
      'requestClipboardAccess',
      'requestMicrophone',
      'setHistoryEnabled',
      'setIndicator',
      'setIndicatorLevel',
      'setOpenAtLogin',
      'setShortcut',
      'setStopShortcut',
      'setTheme',
      'showSetup',
      'suggestShortcuts',
      'suspendShortcut',
      'writeClipboard',
    ],
  ]);
  const camera = await page.evaluate(() =>
    navigator.mediaDevices.getUserMedia({ video: true }).then(
      () => 'granted',
      (error: DOMException) => error.name,
    ),
  );
  expect(camera).toBe('NotAllowedError');
  expect(await page.evaluate(() => window.open('https://example.com') === null)).toBe(true);
  expect(
    await page.evaluate(() =>
      fetch('https://example.com').then(
        () => 'sent',
        () => 'blocked',
      ),
    ),
  ).toBe('blocked');
  await expect(page.evaluate(() => window.desktop!.writeClipboard(''))).rejects.toThrow('invalid clipboard text');
  await expect(page.evaluate(() => window.desktop!.setShortcut('A'))).rejects.toThrow('invalid shortcut');
  await expect(page.evaluate(() => window.desktop!.setStopShortcut('A'))).rejects.toThrow('invalid shortcut');
});

test('shows the guide at the first start, and again from the menu', async () => {
  const guide = page.getByRole('dialog', { name: 'Guide' });
  const mac = process.platform === 'darwin';
  await expect(guide).toBeVisible();
  await expect(guide.locator('.steps .keys')).toHaveText(
    mac ? ['⌥D', '⌥D', '⌘V'] : ['CtrlShiftSpace', 'CtrlShiftSpace', 'CtrlV'],
  );
  await guide.getByRole('button', { name: 'Close' }).click();
  await expect(guide).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start speaking' })).toBeEnabled({ timeout: 45_000 });
  await expect(guide).toBeHidden();
  if (mac) {
    await app.evaluate(({ Menu }) => {
      const help = Menu.getApplicationMenu()!.items.find((item) => item.role === 'help')!;
      (help.submenu!.items.find((item) => item.label.endsWith('Guide'))!.click as () => void)();
    });
  } else await page.keyboard.press('Control+/');
  await expect(guide).toBeVisible();
  await guide.getByRole('radio', { name: 'How it works' }).check();
  await expect(guide).toContainText(mac ? 'Your voice never leaves this Mac.' : 'Your voice never leaves this');
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
});

test('changes both shortcuts in the guide', async () => {
  const guide = page.getByRole('dialog', { name: 'Guide' });
  const change = (step: string) => guide.getByRole('button', { name: `Change the shortcut for ${step}` });
  const lastKeys = guide.locator('.steps > li > .setting > .keys kbd:last-child');
  const current = () => page.evaluate(() => window.desktop!.getShortcut());
  await page.getByRole('button', { name: 'Guide' }).click();
  try {
    await change('Speak').click();
    await page.keyboard.press('Control+Alt+Shift+F7');
    // Both steps follow, because one shortcut does both.
    await expect(lastKeys).toHaveText(['F7', 'F7', 'V']);
    expect(await app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Control+Alt+Shift+F7'))).toBe(true);
    await change('Stop').click();
    await expect(guide.getByRole('button', { name: 'Same as start' })).toHaveCount(0);
    await page.keyboard.press('Control+Alt+Shift+F8');
    await expect(lastKeys).toHaveText(['F7', 'F8', 'V']);
    // Esc ends only the change, not the guide.
    await change('Stop').click();
    await page.keyboard.press('Escape');
    await expect(change('Stop')).toBeVisible();
    await change('Stop').click();
    await guide.getByRole('button', { name: 'Same as start' }).click();
    await expect(lastKeys).toHaveText(['F7', 'F7', 'V']);
    expect((await current()).stop).toBeNull();
  } finally {
    await page.evaluate(async (accelerator) => {
      await window.desktop!.setStopShortcut(null);
      await window.desktop!.setShortcut(accelerator);
    }, DEFAULT);
    // The page learns of it when it loads.
    await page.reload();
  }
  await expect(page.getByRole('button', { name: 'Start speaking' })).toBeEnabled({ timeout: 45_000 });
  expect((await current()).accelerator).toBe(DEFAULT);
});

test('stops with a shortcut of its own, which other apps keep until then', async () => {
  const STOP = 'Control+Alt+Shift+F8';
  // Linux keeps it registered; see ShortcutManager.
  const held = process.platform === 'linux';
  const registered = (accelerator: string) =>
    app.evaluate(({ globalShortcut }, value) => globalShortcut.isRegistered(value), accelerator);
  const pressStop = () =>
    app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'));
      window!.webContents.send('dictation:stop');
    });
  const row = page.locator('.setting.shortcut').nth(1);
  const root = page.locator('.app');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
  await expect(row).toContainText('Same');
  await row.locator('.key').click();
  await expect(row).toContainText('Hold one or more of');
  // A single letter would be lost for typing, so the field says what is missing.
  await page.keyboard.press('k');
  await expect(row).toContainText('does not work alone');
  // The keys appear while they are held. Three modifiers and a key are fine.
  await page.keyboard.down('Control');
  await page.keyboard.down('Alt');
  await expect(row.locator('.key kbd')).toHaveText(
    process.platform === 'darwin' ? ['⌃', '⌥', '…'] : ['Ctrl', 'Alt', '…'],
  );
  await page.keyboard.down('Shift');
  await page.keyboard.press('F8');
  for (const key of ['Shift', 'Alt', 'Control']) await page.keyboard.up(key);
  await expect(row.locator('kbd').last()).toHaveText('F8');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.status kbd').last()).toHaveText('F8');
  expect(await registered(DEFAULT)).toBe(true);
  expect(await registered(STOP)).toBe(held);
  try {
    // Without a recording it must not start one.
    await pressStop();
    await page.waitForTimeout(300);
    await expect(root).toHaveAttribute('data-phase', 'ready');
    // The guide shows the new keys, and makes room when someone tries them.
    await page.keyboard.press('ControlOrMeta+/');
    await expect(page.locator('.steps kbd').filter({ hasText: 'F8' })).toHaveCount(1);
    await toggle();
    await expect(root).toHaveAttribute('data-phase', 'recording');
    await expect(page.getByRole('dialog', { name: 'Guide' })).toBeHidden();
    await expect.poll(() => registered(STOP)).toBe(true);
    await expect(page.locator('.transcript')).toContainText(/before friday/i, { timeout: 20_000 });
    await pressStop();
    await expect(root).toHaveAttribute('data-phase', 'copied');
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toMatch(SPOKEN);
    await expect.poll(() => registered(STOP)).toBe(held);
    // The first shortcut still stops, too.
    await toggle();
    await expect(root).toHaveAttribute('data-phase', 'recording');
    await toggle();
    await expect(root).not.toHaveAttribute('data-phase', /recording|finalizing/);
  } finally {
    await restoreClipboard();
  }
  await page.getByRole('button', { name: 'Settings' }).click();
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect(row).toContainText('Same');
  expect(await page.evaluate(async () => (await window.desktop!.getShortcut()).stop)).toBeNull();
  await page.getByRole('button', { name: 'Close' }).click();
});

test('dictates at once, without a download, into the clipboard while another app is in front', async () => {
  await expect(page.getByRole('button', { name: 'Start speaking' })).toBeEnabled({ timeout: 45_000 });
  try {
    // Another app comes to the front, or the window is closed: both are how the shortcut is used.
    if (process.platform === 'darwin') execFileSync('open', ['-a', 'Finder']);
    else await setMainWindow('hide');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow() === null)).toBe(true);
    await watchActivation();
    await toggle();
    await expect.poll(indicator).toMatchObject({ visible: true, focused: false, focusable: false });
    await expect.poll(async () => (await indicator()).text).toContain('Listening');
    await expect(page.locator('.transcript')).toContainText(/before friday/i, { timeout: 20_000 });
    await toggle();
    await expect.poll(async () => (await indicator()).text).toBe('Copied');
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toMatch(SPOKEN);
    await expect.poll(async () => (await indicator()).visible, { timeout: 5_000 }).toBe(false);
    expect(await activations()).toBe(0);
  } finally {
    await setMainWindow('show');
    await restoreClipboard();
  }
});

test('keeps the computer awake only while listening, and stops when it is locked', async () => {
  const root = page.locator('.app');
  const keptAwake = () =>
    execFileSync('pmset', ['-g', 'assertions'], { encoding: 'utf8' })
      .split('\n')
      .some((line) => line.includes(`pid ${app.process().pid}(`) && line.includes('NoDisplaySleepAssertion'));
  const mac = process.platform === 'darwin';
  try {
    if (mac) expect(keptAwake()).toBe(false);
    await toggle();
    await expect(root).toHaveAttribute('data-phase', 'recording');
    if (mac) await expect.poll(keptAwake).toBe(true);
    await expect(page.locator('.transcript')).toContainText(/before friday/i, { timeout: 20_000 });
    // What the system reports when the screen is locked. Really locking it would end the test.
    await app.evaluate(({ powerMonitor }) => void powerMonitor.emit('lock-screen'));
    await expect(root).toHaveAttribute('data-phase', 'copied');
    await expect(page.locator('.transcript')).toContainText(SPOKEN);
    if (mac) await expect.poll(keptAwake).toBe(false);
    await app.evaluate(({ powerMonitor }) => void powerMonitor.emit('unlock-screen'));
    // Ready again afterwards.
    await toggle();
    await expect(root).toHaveAttribute('data-phase', 'recording');
    await toggle();
    await expect(root).not.toHaveAttribute('data-phase', /recording|finalizing/);
  } finally {
    await restoreClipboard();
  }
});

test('downloads another language and removes it again', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const hindi = page.locator('.setting', { hasText: 'Hindi' }).last();
  await expect(hindi).toContainText('Downloads 36 MB');
  await hindi.getByRole('switch').check();
  await expect(hindi).toContainText('Ready', { timeout: 45_000 });
  await hindi.getByRole('switch').uncheck();
  await expect(hindi).toContainText('Downloads 36 MB');
  await page.getByRole('button', { name: 'Close' }).click();
});

test('changes the shortcut and keeps the old one on a conflict', async () => {
  const registered = (accelerator: string) =>
    app.evaluate(({ globalShortcut }, value) => globalShortcut.isRegistered(value), accelerator);
  expect(await registered(DEFAULT)).toBe(true);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.key').first().click();
  await expect.poll(() => registered(DEFAULT)).toBe(false);
  await page.keyboard.press('Control+Alt+Shift+F9');
  await expect.poll(() => registered('Control+Alt+Shift+F9')).toBe(true);
  expect(await registered(DEFAULT)).toBe(false);

  // Make the next registration fail the way an occupied shortcut does.
  await app.evaluate(({ globalShortcut }) => {
    const original = globalShortcut.register.bind(globalShortcut);
    globalShortcut.register = (accelerator, callback) =>
      accelerator !== 'Control+Alt+Shift+F10' && original(accelerator, callback);
  });
  await page.locator('.key').first().click();
  await page.keyboard.press('Control+Alt+Shift+F10');
  await expect(page.locator('.setting').first()).toContainText('used by another app');
  expect(await registered('Control+Alt+Shift+F9')).toBe(true);

  if (process.platform === 'darwin') {
    // macOS lets apps register Command+Space although Spotlight owns it, so the app has to notice by itself.
    const change = await page.evaluate(() => window.desktop!.setShortcut('Command+Space'));
    expect(change).toEqual({ accelerator: 'Control+Alt+Shift+F9', problem: null, stop: null, refused: 'system' });
    await page.locator('.key').first().click();
    await page.getByRole('button', { name: 'Use ⌥ G' }).click();
    await expect.poll(() => registered('Alt+G')).toBe(true);
    await page.locator('.key').first().click();
    await page.keyboard.press('Alt+Space');
    await expect(page.locator('.setting').first()).toContainText('ChatGPT');
    await page.locator('.key').first().click();
    await page.keyboard.press('Control+Alt+Shift+F9');
    await expect.poll(() => registered('Control+Alt+Shift+F9')).toBe(true);
  }
  await page.getByRole('button', { name: 'Close' }).click();
});

test('keeps the close button in place while the shortcut field changes size', async () => {
  test.skip(process.platform !== 'darwin', 'Suggestions exist only on macOS');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.key').first().click();
  await expect(page.locator('.suggestions')).toBeVisible();
  const close = page.getByRole('button', { name: 'Close' });
  const before = await close.boundingBox();
  // Pressing ends the capture, which hides the suggestions while the button is still held.
  await close.hover();
  await page.mouse.down();
  await expect(page.locator('.suggestions')).toBeHidden();
  expect(await close.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('remembers the last five texts copied in other apps, also without a window', async () => {
  test.skip(process.platform !== 'darwin', 'Clipboard history exists only on macOS');
  const env = { ...process.env, LC_ALL: 'en_US.UTF-8' };
  /** Copies in another process, as any other app would. */
  const copyElsewhere = (text: string) => execFileSync('pbcopy', { input: text, env });
  const clipboardText = () => execFileSync('pbpaste', { encoding: 'utf8', env });
  const entries = page.locator('.entries button');
  const newest = () => page.evaluate(async () => (await window.desktop!.getHistory()).entries[0]?.preview);
  try {
    // First of all, so that nothing of the user's can appear in a test report.
    await page.evaluate(() => window.desktop!.clearHistory());
    const texts = ['one', 'two\n  lines\n\nthree 👩‍👩‍👧‍👦 నమస్కారం', 'x'.repeat(5000), 'four', 'five', 'six'];
    for (const text of texts) {
      copyElsewhere(text);
      await expect.poll(newest).toBe(text.slice(0, 300));
    }
    await page.keyboard.press('Meta+y');
    await expect(entries).toHaveCount(5);
    await expect(entries.nth(0)).toBeFocused();
    await expect(entries.nth(0)).toContainText('six');
    await expect(entries.nth(0)).toHaveAttribute('aria-current', 'true');
    await expect(entries.nth(3)).toContainText(/Just now\s*· 5,000 characters/);
    await expect(entries.nth(0)).toContainText('On the clipboard');
    await expect(entries.nth(1)).toContainText('Just now');
    await expect(page.getByRole('dialog', { name: 'Copied text' })).toContainText('Your 5 most recent');
    await expect(page.locator('.entries')).not.toContainText('one');

    // The number keys work at once, and the text comes back complete.
    await page.keyboard.press('5');
    await expect(entries.nth(0)).toContainText('నమస్కారం');
    expect(clipboardText()).toBe(texts[1]);
    await expect(entries).toHaveCount(5);
    await expect(entries.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(entries.nth(0)).toContainText('six');
    expect(clipboardText()).toBe('six');

    // The same list is in the menu bar, where it can be used without opening the window.
    await app.evaluate(({ Menu }) => {
      const original = Menu.buildFromTemplate.bind(Menu);
      Menu.buildFromTemplate = (template) => {
        const menu = original(template);
        Object.assign(globalThis, { lastMenu: menu });
        return menu;
      };
    });
    copyElsewhere('for the\nmenu');
    await expect.poll(newest).toBe('for the\nmenu');
    /** The entries in the menu, after clicking one of them. */
    const menuEntries = (clicked?: number) =>
      app.evaluate((_electron, index) => {
        const read = () =>
          (globalThis as unknown as { lastMenu: Electron.Menu }).lastMenu.items.filter((i) => i.type === 'checkbox');
        if (index !== undefined) (read()[index]!.click as () => void)();
        return read().map((item) => ({ label: item.label, checked: item.checked }));
      }, clicked);
    const before = [
      { label: 'for the menu', checked: true },
      { label: 'six', checked: false },
    ];
    expect((await menuEntries()).slice(0, 2)).toEqual(before);
    // The current entry keeps its check mark when it is chosen again.
    expect((await menuEntries(0)).slice(0, 2)).toEqual(before);
    await menuEntries(1);
    await expect.poll(clipboardText).toBe('six');
    await expect.poll(async () => (await menuEntries())[0]).toEqual({ label: 'six', checked: true });

    // Closing the window leaves the app running in the menu bar.
    await setMainWindow('close');
    copyElsewhere('while closed');
    await expect.poll(newest).toBe('while closed');
    await setMainWindow('show');
    await setMainWindow('minimize');
    copyElsewhere('while minimized');
    await expect.poll(newest).toBe('while minimized');
    await setMainWindow('show');

    // Switching directly from one sheet to the other.
    await page.keyboard.press('Meta+,');
    await expect(page.locator('dialog[open]')).toHaveAttribute('aria-label', 'Settings');
    await page.keyboard.press('Meta+y');
    await expect(page.locator('dialog[open]')).toHaveAttribute('aria-label', 'Copied text');
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(entries).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toContainText('Copy text in any app');
    await page.evaluate(() => window.desktop!.setHistoryEnabled(false));
    copyElsewhere('not remembered');
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => window.desktop!.getHistory())).toEqual({
      status: 'off',
      entries: [],
      currentId: null,
    });
    await page.getByRole('button', { name: 'Turn on' }).click();
    await expect.poll(newest).toBe('not remembered');
    await page.evaluate(() => window.desktop!.clearHistory());
    await page.getByRole('button', { name: 'Close' }).click();
  } finally {
    await restoreClipboard();
  }
});

test('applies the chosen theme to every window and the native parts', async () => {
  const appearance = () =>
    app.evaluate(async ({ BrowserWindow, nativeTheme }) => {
      const canvases = await Promise.all(
        BrowserWindow.getAllWindows().map(
          (window) =>
            window.webContents.executeJavaScript(
              'getComputedStyle(document.documentElement).colorScheme + matchMedia("(prefers-color-scheme: dark)").matches',
            ) as Promise<string>,
        ),
      );
      return { source: nativeTheme.themeSource, dark: nativeTheme.shouldUseDarkColors, canvases };
    });
  // Dark is the default.
  expect(await appearance()).toMatchObject({ source: 'dark', dark: true });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Light' }).check();
  await expect.poll(appearance).toMatchObject({ source: 'light', dark: false });
  // The line is drawn on a canvas, which has to follow as well. Its first pixel in the middle is the resting line.
  const line = () =>
    page.locator('.voice-line').evaluate((canvas: HTMLCanvasElement) => {
      const middle = canvas.getContext('2d')!.getImageData(4, 0, 1, canvas.height).data;
      const visible = Array.from({ length: canvas.height }, (_, y) => middle.slice(y * 4, y * 4 + 4)).filter(
        (p) => p[3]! > 100,
      );
      return visible.length > 0 ? visible[0]![0]! : -1;
    });
  await expect.poll(line).toBeGreaterThan(150);
  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect.poll(line).toBeLessThan(100);
  await expect.poll(appearance).toEqual({ source: 'dark', dark: true, canvases: ['light darktrue', 'light darktrue'] });
  await page.getByRole('button', { name: 'Close' }).click();
});

test('hides on close, and restarts offline with the model, the shortcut and the theme', async () => {
  const hidden = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!;
    window.close();
    return !window.isDestroyed() && !window.isVisible();
  });
  expect(hidden).toBe(true);
  // Quit while recording: the app has to exit cleanly.
  await toggle();
  await expect(page.locator('.app')).toHaveAttribute('data-phase', 'recording');
  await app.close();

  await launch();
  await app.evaluate(({ session }) => session.defaultSession.enableNetworkEmulation({ offline: true }));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start speaking' })).toBeEnabled({ timeout: 20_000 });
  expect(await page.evaluate(() => window.desktop!.getShortcut())).toEqual({
    accelerator: 'Control+Alt+Shift+F9',
    problem: null,
    stop: null,
  });
  expect(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark');
  // The history is not saved: at most the text that is on the clipboard anyway is there after a restart.
  expect(await page.evaluate(async () => (await window.desktop!.getHistory()).entries.length)).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await page.getByRole('button', { name: 'Close' }).click();
});

test('recovers when its page crashes, and quits when all its processes are stopped at once', async () => {
  const kill = (signal: NodeJS.Signals, includeMain: boolean) =>
    app.evaluate(
      ({ app: electronApp }, options) => {
        for (const { pid, type } of electronApp.getAppMetrics()) {
          if (type === 'Tab') process.kill(pid, options.signal);
        }
        if (options.includeMain) setTimeout(() => process.kill(process.pid, options.signal), 50);
      },
      { signal, includeMain },
    );
  await kill('SIGKILL', false);
  await expect
    .poll(
      () =>
        app
          .evaluate(({ BrowserWindow }) => {
            const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!;
            if (window.webContents.isCrashed() || window.webContents.isLoading()) return '';
            return window.webContents.executeJavaScript(
              'document.querySelector(".app")?.dataset.phase',
            ) as Promise<string>;
          })
          // Asked at the moment the page disappeared.
          .catch(() => ''),
      { timeout: 15_000 },
    )
    .toBe('ready');

  const exited = new Promise((resolve) => app.process().once('exit', resolve));
  await kill('SIGTERM', true);
  const killedAt = Date.now();
  await exited;
  // Well before the app's own time limit for quitting.
  expect(Date.now() - killedAt).toBeLessThan(2000);
  // The other tests' cleanup expects a running app.
  await launch();
});
