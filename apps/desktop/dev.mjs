// Runs the Vite dev server and Electron against it.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { buildMain } from './build.mjs';

const root = import.meta.dirname;
const url = 'http://localhost:5173';
await buildMain();
const vite = spawn('pnpm', ['dev'], { cwd: join(root, '../client'), stdio: 'inherit' });
const deadline = Date.now() + 30_000;
while (
  !(await fetch(url).then(
    (response) => response.ok,
    () => false,
  ))
) {
  if (vite.exitCode !== null || Date.now() > deadline) {
    vite.kill();
    throw new Error('The dev server did not start');
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}
const electron = spawn(createRequire(import.meta.url)('electron'), [root, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, DEV_SERVER_URL: url },
});
electron.on('exit', (code) => {
  vite.kill();
  process.exit(code ?? 0);
});
