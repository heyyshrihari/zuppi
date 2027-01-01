import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import vercel from '../../../vercel.json' with { type: 'json' };
import { CSP_HEADER } from '../../../packages/core/src/csp';
import { LANGUAGES } from '../../../packages/asr/src/registry';
import { detectSystem } from '../src/system';

it.each([
  ['mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15', 0],
  ['mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0', 0],
  ['windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36', 10],
  ['linux', 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0', 0],
  ['phone', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36', 5],
  // An Android tablet and an iPad, which pretend to be computers.
  ['phone', 'Mozilla/5.0 (Linux; Android 15; Pixel Tablet) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36', 5],
  ['phone', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15', 5],
  ['phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', 5],
  [null, 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36', 0],
])('recognizes %s', (system, userAgent, maxTouchPoints) => {
  expect(detectSystem({ userAgent, maxTouchPoints })).toBe(system);
});

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

it('names the languages of the app', () => {
  const names = new Intl.ListFormat('en-GB').format(LANGUAGES.map(({ name }) => name));
  expect(page).toContain(`id="language-names">${names}.</p>`);
});

it('links to the files that the release workflow publishes', () => {
  const config = readFileSync(new URL('../../desktop/electron-builder.config.cjs', import.meta.url), 'utf8');
  expect(config).toContain('-${os}.${ext}');
  for (const file of ['mac.dmg', 'win.exe', 'linux.deb', 'linux.AppImage']) expect(page).toContain(`%FILES%-${file}"`);
});

it('gives the live app the security policy of the app, and lets only the website show it', () => {
  const { headers } = vercel.headers.find(({ source }) => source === '/try(.*)')!;
  const policy = headers.find(({ key }) => key === 'Content-Security-Policy')!.value;
  expect(policy).toBe(CSP_HEADER.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
});
