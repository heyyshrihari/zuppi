import { type Page, expect, test } from '@playwright/test';
import { serveModels } from './models';

const HINDI = /मौसम बहुत अच्छा है/;
const record = (page: Page) => page.getByRole('button', { name: 'Start speaking' });
const openSettings = (page: Page) => page.getByRole('button', { name: 'Settings' }).click();
const languageSwitch = (page: Page, name: string) => page.locator('dialog[open]').getByRole('switch', { name });

async function setUp(page: Page): Promise<() => string[]> {
  const downloads = await serveModels(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Download/ }).click();
  await expect(record(page)).toBeEnabled({ timeout: 30_000 });
  return downloads;
}

async function addHindi(page: Page): Promise<void> {
  await openSettings(page);
  await languageSwitch(page, 'Hindi').check();
  await expect(page.locator('.setting', { hasText: 'Hindi' }).last()).toContainText('Ready', { timeout: 30_000 });
}

/** The fake microphone speaks Hindi. */
test('detects Hindi although it expected English, and starts with Hindi the next time', async ({ page }) => {
  const downloads = await setUp(page);
  await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en');
  await addHindi(page);
  expect(downloads().sort()).toEqual(['en-es-it-pt.tzf.gz', 'hi-mr-ur.tzf.gz', 'silero_vad.onnx.gz', 'tinylid.bin.gz']);
  // Another language does not switch detection on: that stays the user's choice.
  const choice = page.locator('dialog[open]').getByRole('combobox', { name: 'Language' });
  await expect(choice).toHaveValue('en');
  await choice.selectOption('auto');
  await page.getByRole('button', { name: 'Close' }).click();

  await record(page).click({ timeout: 15_000 });
  await expect(page.locator('.status')).toContainText('Hindi', { timeout: 15_000 });
  await expect(page.locator('.transcript')).toContainText(HINDI, { timeout: 20_000 });
  await expect(page.locator('.transcript')).toHaveAttribute('lang', 'hi');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-phase', 'copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(HINDI);

  // Remembered, also after a restart without a network.
  await page.unroute('https://huggingface.co/**');
  await page.route('https://huggingface.co/**', (route) => route.abort());
  await page.reload();
  await expect(record(page)).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('auto');
  await record(page).click();
  await expect(page.locator('.status')).toContainText('Hindi', { timeout: 1000 });
});

test('recognizes a chosen language, and removes one that is turned off', async ({ page }) => {
  await setUp(page);
  await addHindi(page);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('hi');
  await record(page).click({ timeout: 15_000 });
  await expect(page.locator('.transcript')).toContainText(HINDI, { timeout: 20_000 });
  await page.keyboard.press('Escape');

  await openSettings(page);
  await languageSwitch(page, 'Hindi').uncheck();
  await expect(page.locator('.setting', { hasText: 'Hindi' }).last()).toContainText('Downloads 36 MB');
  await expect(page.locator('dialog[open]').getByRole('combobox', { name: 'Language' })).toHaveValue('en');
  // The last language cannot be turned off.
  await expect(languageSwitch(page, 'English')).toBeDisabled();
});

test('keeps working with the old languages when a download fails', async ({ page }) => {
  await setUp(page);
  await page.route(/hi-mr-ur/, (route) => route.abort());
  await openSettings(page);
  await languageSwitch(page, 'Hindi').click();
  await expect(page.locator('.setting', { hasText: 'Hindi' }).last()).toContainText('Could not be downloaded', {
    timeout: 20_000,
  });
  await expect(languageSwitch(page, 'Hindi')).not.toBeChecked();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(record(page)).toBeEnabled();
});
