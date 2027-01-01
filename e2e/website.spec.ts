import { expect, test } from '@playwright/test';

const FILES = 'https://github.com/heyyshrihari/zuppi/releases/latest/download/Zuppi';
const AGENTS = {
  Mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
  Windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
  Linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
};

for (const [name, file, keys] of [
  ['Mac', 'mac.dmg', '⌥D'],
  ['Windows', 'win.exe', 'CtrlShiftSpace'],
  ['Linux', 'linux.deb', 'CtrlShiftSpace'],
] as const) {
  test.describe(name, () => {
    test.use({ userAgent: AGENTS[name] });
    test('offers the right file with one click, and the others below', async ({ page }) => {
      const problems: string[] = [];
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
      page.on('pageerror', (error) => problems.push(error.message));
      await page.goto('/');
      await expect(page.getByRole('link', { name: `Download for ${name}` })).toHaveAttribute(
        'href',
        `${FILES}-${file}`,
      );
      await expect(page.locator('.systems article').first()).toContainText(name);
      await expect(page.locator('.systems a[href*="/download/"]')).toHaveCount(4);
      // The recording of the app, with the keys of this system.
      await expect(page.locator('#demo')).toHaveAttribute('data-state', 'listening');
      await expect(page.locator('video')).toHaveJSProperty('error', null);
      expect(await page.locator('video').evaluate((video: HTMLVideoElement) => video.currentSrc)).toContain(
        name === 'Mac' ? 'dictation-mac' : 'dictation-windows',
      );
      await page.getByRole('button', { name: 'Pause' }).click();
      await expect(page.locator('.big-keys:visible')).toHaveText(keys);
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.fonts.check('800 20px Archivo'))).toBe(true);
      expect(problems).toEqual([]);
    });
  });
}

test('a click on a download starts it, and the page stays', async ({ page, context }) => {
  // Answers like GitHub does for the file of a published release.
  await context.route('https://github.com/**/releases/latest/download/*', (route) =>
    route.fulfill({
      body: 'installer',
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename=${route.request().url().split('/').at(-1)}`,
      },
    }),
  );
  await page.goto('/');
  for (const link of [
    page.locator('#main-download'),
    ...(await page.locator('.systems a[href*="/download/"]').all()),
  ]) {
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    expect((await link.getAttribute('href'))!.endsWith(`/${download.suggestedFilename()}`)).toBe(true);
    await expect(page).toHaveURL('/');
  }
});

test('tells search engines and link previews what they need', async ({ page, request }) => {
  await page.goto('/');
  const site = (await page.locator('link[rel=canonical]').getAttribute('href'))!;
  expect(await (await request.get('/robots.txt')).text()).toContain(`Sitemap: ${site}sitemap.xml`);
  expect(await (await request.get('/sitemap.xml')).text()).toContain(`<loc>${site}</loc>`);
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as {
    '@graph': { '@type': string }[];
  };
  expect(data['@graph'].map((item) => item['@type'])).toEqual(['WebSite', 'SoftwareApplication']);
  const image = (await page.locator('meta[property="og:image"]').getAttribute('content'))!;
  const pictures = [new URL(image).pathname, '/icon-96.png', '/apple-touch-icon.png'];
  for (const path of pictures) expect((await request.get(path)).headers()['content-type']).toBe('image/png');
  expect((await request.get('/try/index.html')).headers()['x-robots-tag']).toBe('noindex');
  expect((await request.get('/nothing-here')).status()).toBe(404);
});

test('the recording shows all languages one after the other, and begins again', async ({ page }) => {
  await page.goto('/');
  const demo = page.locator('#demo');
  const current = demo.locator('.tongues [aria-pressed=true]');
  const jump = (to: string) =>
    page.locator('video').evaluate((video: HTMLVideoElement, to) => {
      video.currentTime = to === 'end' ? video.duration - 0.6 : Number(to);
    }, to);
  await expect(demo).toHaveAttribute('data-state', 'listening');
  await expect(current).toHaveText('English');
  // By itself from the copied text to the next language.
  await jump('7');
  await expect(demo).toHaveAttribute('data-state', 'copied');
  await expect(current).toHaveText('हिन्दी', { timeout: 6000 });
  await expect(demo).toHaveAttribute('data-state', 'listening');
  // Or where the visitor wants to go.
  for (const name of ['తెలుగు', 'Español', 'Italiano', 'Português']) {
    await demo.getByRole('button', { name }).click();
    await expect(current).toHaveText(name);
    await expect(demo).toHaveAttribute('data-state', 'listening');
  }
  await jump('end');
  await expect(current).toHaveText('English', { timeout: 6000 });
});

test('the recording can be paused, and rests out of sight', async ({ page }) => {
  await page.goto('/');
  const video = page.locator('video');
  const isPaused = () => video.evaluate((element: HTMLVideoElement) => element.paused);
  await expect.poll(isPaused).toBe(false);
  await page.locator('#download').scrollIntoViewIfNeeded();
  await expect.poll(isPaused).toBe(true);
  await page.locator('h1').scrollIntoViewIfNeeded();
  await expect.poll(isPaused).toBe(false);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(isPaused).toBe(true);
  await page.locator('#download').scrollIntoViewIfNeeded();
  await page.locator('h1').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(await isPaused()).toBe(true);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(isPaused).toBe(false);
});

test('explains privacy on a page of its own, and leaves the website only for the source code', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  const repository = 'https://github.com/heyyshrihari/zuppi';
  const outside = () =>
    page
      .locator('a[href^="http"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')!))
      .then((links) => new Set(links.filter((link) => !link.includes('/releases/latest/download/'))));
  await page.goto('/');
  // Besides the code: the study behind a number, and Apple's own explanation.
  expect(await outside()).toEqual(
    new Set(['https://arxiv.org/abs/1608.07323', repository, 'https://support.apple.com/102445']),
  );
  await page.locator('footer').getByRole('link', { name: 'Privacy' }).click();
  await expect(page).toHaveURL('/privacy/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your voice stays with you.');
  expect(await outside()).toEqual(new Set([repository]));
  for (const width of [360, 820, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.locator('footer').getByRole('link', { name: 'Download' }).click();
  await expect(page.locator('#download')).toBeInViewport();
  expect(problems).toEqual([]);
});

test('the visitor can type against the voice', async ({ page }) => {
  await page.goto('/');
  const field = page.getByRole('textbox');
  const verdict = page.locator('.verdict');
  await field.pressSequentially('could you book a tabby');
  await expect(page.locator('.sentence .right')).toHaveCount(4);
  await expect(page.locator('.sentence .wrong')).toHaveText('table');
  await field.press('Backspace');
  await field.press('Backspace');
  await field.pressSequentially('le for six on saturday evening somewhere quiet close to the station');
  await expect(page.locator('.sentence .wrong')).toHaveCount(0);
  await expect(verdict).toHaveText(/^\d+\.\d s\. /);
  const shown = await page.locator('.by-hand output').textContent();
  await page.waitForTimeout(300);
  await expect(page.locator('.by-hand output')).toHaveText(shown!);
  // A new try starts from zero.
  await field.blur();
  await field.focus();
  await expect(field).toHaveValue('');
  await expect(verdict).toHaveText('');
});

test('shows a text of its own in each app, with the keyboard as well', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.scene:visible')).toHaveClass(/slack/);
  await page.getByRole('radio', { name: 'Slack' }).focus();
  expect(new Set(await page.locator('.pasted').allTextContents()).size).toBe(5);
  for (const [app, text] of [
    ['teams', 'Quick update'],
    ['whatsapp', 'Happy birthday!'],
    ['email', 'Hi, Priya'],
    ['chatgpt', 'Act as a travel planner'],
  ] as const) {
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.scene:visible')).toHaveClass(new RegExp(app));
    await expect(page.locator('.scene:visible .pasted')).toContainText(text);
  }
});

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [820, 1180],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
] as const) {
  test(`nothing is cut off at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.evaluate(() =>
      document.querySelectorAll('.unread').forEach((heading) => heading.classList.remove('unread')),
    );
    await page.waitForTimeout(1300);
    const outside = await page.evaluate(() => {
      const found: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        const { left, right, width: wide } = range.getBoundingClientRect();
        if (wide > 0 && (left < 0 || right > innerWidth - 16)) found.push(walker.currentNode.textContent!.trim());
      }
      return found.filter(Boolean);
    });
    expect(outside).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const box = (await page.locator('#main-download').boundingBox())!;
    expect(box.y + box.height).toBeLessThan(height);
    // The voice stays below the text and the button next to it.
    const note = (await page.locator('.note').boundingBox())!;
    const voice = (await page.locator('.voice').boundingBox())!;
    expect(voice.y).toBeGreaterThan(note.y + note.height);
  });
}

test.describe('phone', () => {
  test.use({
    viewport: { width: 375, height: 700 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
  });
  test('says that the app is for computers, and fits the screen', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.note')).toContainText('For computers.');
    await expect(page.locator('#main-download')).toHaveAttribute('href', '#download');
    await expect(page.locator('#others')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('still leads to every download', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#main-download')).toHaveAttribute('href', '#download');
    await expect(page.locator('.systems a[href*="/download/"]')).toHaveCount(4);
  });
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('shows the result without playing', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(300);
    await expect(page.locator('#demo')).toHaveAttribute('data-state', 'copied');
    expect(await page.locator('video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  });
});
