// Renders the desktop icons from the SVG source. Needs the Playwright browser.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = join(import.meta.dirname, '..');
const build = join(root, 'apps/desktop/build');
const icon = await readFile(join(root, 'apps/client/public/icon.svg'), 'utf8');
// macOS colors template images itself, so only the shape matters.
const tray =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"><path d="M3 7.5v3M6 5v8M9 2.5v13M12 5v8M15 7.5v3" stroke="#000" stroke-width="1.6" stroke-linecap="round"/></svg>';

const browser = await chromium.launch();
async function render(svg, size, path) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
  await page.screenshot({ path, omitBackground: true });
  await page.close();
}
await Promise.all([
  render(icon, 1024, join(build, 'icon.png')),
  render(icon.replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"'), 32, join(build, 'tray/tray.png')),
  render(icon.replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"'), 64, join(build, 'tray/tray@2x.png')),
  render(tray, 18, join(build, 'tray/trayTemplate.png')),
  render(tray, 36, join(build, 'tray/trayTemplate@2x.png')),
]);
await browser.close();
