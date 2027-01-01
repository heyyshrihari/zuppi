import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { buildNative } from './native/build.mjs';

const root = import.meta.dirname;
const out = join(root, 'dist');
const client = join(root, '../client/dist');

/** Bundles the main process and the preload scripts, and compiles the native module. */
export async function buildMain() {
  await rm(out, { recursive: true, force: true });
  await build({
    entryPoints: ['main', 'preload', 'indicator-preload'].map((name) => join(root, 'src', `${name}.ts`)),
    outdir: out,
    outExtension: { '.js': '.cjs' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    logLevel: 'warning',
  });
  if (process.platform === 'darwin') {
    for (const name of ['pasteboard', 'glass']) buildNative(name, join(out, `native/${name}.node`));
  }
  await cp(join(root, 'build/tray'), join(out, 'icons'), { recursive: true });
}

/** Puts the model of the default language into the app. Downloaded once, then kept in `.models`. */
async function bundleModel() {
  const { outputFiles } = await build({
    entryPoints: [join(root, '../../packages/asr/src/registry.ts')],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const { BUNDLED_FILES } = await import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
  );
  const cache = join(root, '../../.models');
  const target = join(out, 'renderer/models');
  await Promise.all([mkdir(cache, { recursive: true }), mkdir(target, { recursive: true })]);
  const isIntact = (bytes, { sha256 }) => createHash('sha256').update(bytes).digest('hex') === sha256;
  for (const file of BUNDLED_FILES) {
    const cached = join(cache, file.sha256);
    let bytes = await readFile(cached).catch(() => null);
    if (!bytes || !isIntact(bytes, file)) {
      console.log(`Downloading ${file.url}`);
      const response = await fetch(file.url, { signal: AbortSignal.timeout(300_000) });
      if (!response.ok) throw new Error(`${file.url}: HTTP ${response.status}`);
      bytes = Buffer.from(await response.arrayBuffer());
      if (!isIntact(bytes, file)) throw new Error(`${file.url}: wrong checksum`);
      await writeFile(cached, bytes);
    }
    await writeFile(join(target, file.url.split('/').at(-1)), bytes);
  }
}

if (process.argv[1] === import.meta.filename) {
  if (!existsSync(join(client, 'index.html'))) throw new Error('Build the client first: pnpm build:web');
  await buildMain();
  await cp(client, join(out, 'renderer'), { recursive: true });
  await bundleModel();
}
