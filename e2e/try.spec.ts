import { expect, test } from '@playwright/test';
import { serveModels } from './models';

test('visitors can dictate on the website', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  const downloads = await serveModels(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Try it' }).first().click();
  const app = page.frameLocator('iframe');
  const download = app.getByRole('button', { name: /Download/ });
  await expect(download).toBeVisible();
  // Nothing is downloaded before the visitor asks for it.
  expect(downloads()).toEqual([]);
  await download.click();
  await app.getByRole('button', { name: 'Start speaking' }).click({ timeout: 30_000 });
  await expect(app.locator('.transcript')).toContainText(/before friday/i, { timeout: 20_000 });
  await app.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(app.locator('.status')).toHaveText('Copied. Paste anywhere.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/updated project report/i);
  expect(problems).toEqual([]);
});
