import { type Page, expect, test } from '@playwright/test';
import { MODEL_FILES, serveModels } from './models';

const SPOKEN = /please send the updated project report to the marketing team before friday/i;
const recordButton = (page: Page) => page.getByRole('button', { name: 'Start speaking' });
const status = (page: Page) => page.locator('.status');

async function setUp(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Download/ }).click();
  await expect(recordButton(page)).toBeEnabled({ timeout: 30_000 });
}

async function dictate(page: Page): Promise<void> {
  await recordButton(page).click();
  await expect(page.locator('.transcript')).toContainText(/before friday/i, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
}

test('downloads the real model, dictates, copies, and works again without the network', async ({ page }) => {
  const problems: string[] = [];
  const requests: { url: string; method: string }[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => requests.push({ url: request.url(), method: request.method() }));

  await setUp(page);
  await page.evaluate(() => {
    const state = Object.assign(window, { longestFrame: 0 });
    let last = performance.now();
    const tick = (now: number) => {
      state.longestFrame = Math.max(state.longestFrame, now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await recordButton(page).click();
  await expect(page.locator('.partial')).not.toBeEmpty({ timeout: 10_000 });
  await expect(page.locator('.transcript')).toContainText(/before friday/i, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(status(page)).toHaveText('Copied. Paste anywhere.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(SPOKEN);
  // Recognition must not block the interface.
  expect(await page.evaluate(() => (window as unknown as { longestFrame: number }).longestFrame)).toBeLessThan(250);

  // Nothing is sent anywhere: only reads, only from the app and the model host.
  for (const { url, method } of requests) {
    expect(method).toBe('GET');
    expect(url).toMatch(/^(blob:)?(http:\/\/localhost:4173\/|https:\/\/huggingface\.co\/|https:\/\/[\w.-]+\.hf\.co\/)/);
  }
  expect(problems).toEqual([]);

  await page.route(/hf\.co|huggingface\.co/, (route) => route.abort());
  await page.reload();
  await expect(recordButton(page)).toBeEnabled({ timeout: 15_000 });
  await dictate(page);
  await expect(status(page)).toHaveText('Copied. Paste anywhere.');
});

test('offers the Copy button when the browser blocks automatic copying', async ({ page }) => {
  await serveModels(page);
  await page.addInitScript(() => {
    const original = navigator.clipboard.writeText.bind(navigator.clipboard);
    let blocked = true;
    navigator.clipboard.writeText = (text) => {
      if (!blocked) return original(text);
      blocked = false;
      return Promise.reject(new DOMException('denied', 'NotAllowedError'));
    };
  });
  await setUp(page);
  await dictate(page);
  await expect(status(page)).toContainText('blocked');
  await expect(page.locator('.transcript')).toContainText(SPOKEN);
  await page.getByRole('button', { name: 'Copy transcript' }).click();
  await expect(status(page)).toHaveText('Copied. Paste anywhere.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(SPOKEN);
});

test('leaves the clipboard alone for silence and discarded recordings', async ({ page }) => {
  await serveModels(page);
  await setUp(page);
  await page.evaluate(() => navigator.clipboard.writeText('mine'));
  await recordButton(page).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(status(page)).toContainText('No speech heard');
  await recordButton(page).click();
  await expect(page.locator('.partial')).not.toBeEmpty({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(recordButton(page)).toBeEnabled();
  await expect(page.locator('.transcript')).toHaveCount(0);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('mine');
});

test('explains a denied microphone and recovers', async ({ page }) => {
  await serveModels(page);
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let denied = true;
    navigator.mediaDevices.getUserMedia = (constraints) => {
      if (!denied) return original(constraints);
      denied = false;
      return Promise.reject(new DOMException('denied', 'NotAllowedError'));
    };
  });
  await setUp(page);
  await recordButton(page).click();
  await expect(page.getByRole('alert')).toContainText('Microphone access is off');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(status(page)).toContainText('Listening');
});

test('replaces a corrupt model, and removes the model on request', async ({ page }) => {
  const downloads = await serveModels(page);
  await setUp(page);
  expect(downloads()).toHaveLength(2);
  await page.evaluate(
    (key) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('models');
        open.onerror = () => reject(new Error('open failed'));
        open.onsuccess = () => {
          const transaction = open.result.transaction('files', 'readwrite');
          transaction.objectStore('files').put(new ArrayBuffer(100), key);
          transaction.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    MODEL_FILES['silero_vad.onnx.gz']!,
  );
  await page.reload();
  await expect(recordButton(page)).toBeEnabled({ timeout: 15_000 });
  expect(downloads()).toHaveLength(3);

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: /Download/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Download/ })).toBeVisible();
});

test('recovers when the download fails', async ({ page }) => {
  await page.route('https://huggingface.co/**', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: /Download/ }).click();
  await expect(page.getByRole('alert')).toContainText('The download did not finish', { timeout: 20_000 });
  await page.unroute('https://huggingface.co/**');
  await serveModels(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(recordButton(page)).toBeEnabled({ timeout: 30_000 });
});

test('starts dark, offers System, Light and Dark, and remembers the choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const canvas = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const light = 'rgb(251, 251, 252)';
  const dark = 'rgb(22, 23, 25)';
  // Dark is the default, also on a system that is light.
  expect(await canvas()).toBe(dark);
  await page.keyboard.press('ControlOrMeta+,');
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();

  await page.getByRole('radio', { name: 'System' }).check();
  await expect.poll(canvas).toBe(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(canvas).toBe(dark);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  expect(await canvas()).toBe(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.keyboard.press('ControlOrMeta+,');
  await page.getByRole('radio', { name: 'Light' }).check();
  await expect.poll(canvas).toBe(light);
  await page.reload();
  expect(await canvas()).toBe(light);

  await page.emulateMedia({ colorScheme: 'light' });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Light' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(canvas).toBe(dark);
  await page.getByRole('radio', { name: 'System' }).check();
  await expect.poll(canvas).toBe(light);
});

test('has a guide, also without the desktop app', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Guide' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Guide' }).click();
  const guide = page.getByRole('dialog', { name: 'Guide' });
  await expect(guide).toContainText('Click the microphone');
  await expect(guide.getByRole('button', { name: /Change/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  // Where the app makes the promise, it also explains it.
  await page.getByRole('button', { name: 'How it works' }).click();
  await expect(guide).toContainText('Your voice never leaves this device.');
  await expect(guide).toContainText('The speech models are downloaded once');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'How it works' }).click();
  await expect(settings).toBeHidden();
  await expect(guide.getByRole('radio', { name: 'How it works' })).toBeChecked();
});

for (const [platform, accelerator, stop, keys, tip, place, clipboard] of [
  ['darwin', 'Alt+D', null, ['⌥D', '⌥D', '⌘V'], 'System Settings', 'this Mac', 'Apple devices'],
  [
    'win32',
    'CommandOrControl+Shift+Space',
    'Alt+F9',
    ['CtrlShiftSpace', 'AltF9', 'CtrlV'],
    'next to the clock',
    'this PC',
    'Windows can sync',
  ],
  [
    'linux',
    'CommandOrControl+Shift+Space',
    null,
    ['CtrlShiftSpace', 'CtrlShiftSpace', 'CtrlV'],
    'desktop may ask',
    'this computer',
    'keep a history',
  ],
] as const) {
  test(`explains itself on ${platform}`, async ({ page }) => {
    // The page as the desktop app shows it on that system. The system itself is not involved.
    await page.addInitScript(
      (system) => {
        const answers: Record<string, unknown> = {
          getShortcut: {
            accelerator: system.accelerator,
            problem: null,
            stop: system.stop && { accelerator: system.stop, problem: null },
          },
          getHistory: { status: system.platform === 'darwin' ? 'on' : 'unsupported', entries: [], currentId: null },
          getTheme: 'dark',
        };
        const api = new Proxy(
          {},
          {
            get: (_, name: string) => {
              if (name === 'platform') return system.platform;
              if (name === 'hasMaterial') return false;
              return name.startsWith('on') ? () => () => {} : () => Promise.resolve(answers[name] ?? null);
            },
          },
        );
        Object.assign(window, { desktop: api });
      },
      { platform, accelerator, stop },
    );
    await page.setViewportSize({ width: 480, height: 600 });
    await page.goto('/');
    const guide = page.getByRole('dialog', { name: 'Guide' });
    await expect(guide.locator('.steps .keys')).toHaveText([...keys]);
    await expect(guide.locator('.tips')).toContainText(tip);
    await expect(guide.getByText('Copied text', { exact: true })).toHaveCount(platform === 'darwin' ? 1 : 0);
    // Not for pasting: that key belongs to the system.
    await expect(guide.getByRole('button', { name: /^Change the shortcut for/ })).toHaveCount(2);
    await guide.getByRole('radio', { name: 'How it works' }).check();
    await expect(guide).toContainText(`Your voice never leaves ${place}.`);
    await expect(guide).toContainText(clipboard);
  });
}
