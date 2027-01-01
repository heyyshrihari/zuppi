import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { serveModels } from './models';

const fixtures = join(import.meta.dirname, '../.fixtures');
/** These browsers have no fake microphone, so speech is played into a stream that replaces it. */
test('runs the whole audio path', async ({ page }) => {
  await serveModels(page);
  await page.route('**/speech.wav', (route) => route.fulfill({ path: join(fixtures, 'microphone.wav') }));
  await page.addInitScript(() => {
    // On the prototype: WebKit may recreate the `mediaDevices` object and drop properties set on it.
    MediaDevices.prototype.getUserMedia = async () => {
      const context = new AudioContext();
      const speech = await context.decodeAudioData(await (await fetch('/speech.wav')).arrayBuffer());
      const source = new AudioBufferSourceNode(context, { buffer: speech });
      const destination = context.createMediaStreamDestination();
      source.connect(destination);
      source.start();
      return destination.stream;
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Download/ }).click();
  await page.getByRole('button', { name: 'Start speaking' }).click({ timeout: 30_000 });
  await expect(page.locator('.transcript')).toContainText(/before friday/i, { timeout: 25_000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  // Whether automatic copying is allowed differs between browsers; both outcomes must work.
  await expect(page.locator('.app')).toHaveAttribute('data-phase', /copied|clipboard-fallback/);
  await expect(page.locator('.transcript')).toContainText(/please send the updated project report/i);
});
