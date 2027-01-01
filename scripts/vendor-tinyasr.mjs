// Vendors the pinned TinyASR engine source (without its ~2 GB model history).
//   node scripts/vendor-tinyasr.mjs           download the pinned revision and rewrite rust/vendor/tinyasr
//   node scripts/vendor-tinyasr.mjs --check   verify the vendored files offline against UPSTREAM.json
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY = 'dkaraush/tinyasr';
const REVISION = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84';
const INCLUDED = (path) => path.startsWith('src/') || ['Cargo.toml', 'LICENSE', 'README.md'].includes(path);

const target = join(dirname(fileURLToPath(import.meta.url)), '../rust/vendor/tinyasr');
const manifestPath = join(target, 'UPSTREAM.json');

/** The object id git gives a file, so a download can be checked against the pinned commit's tree. */
const gitBlobId = (bytes) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

async function vendor() {
  const tree = await (await get(`https://api.github.com/repos/${REPOSITORY}/git/trees/${REVISION}?recursive=1`)).json();
  if (tree.truncated) throw new Error('GitHub returned a truncated file list');
  const entries = tree.tree.filter((entry) => entry.type === 'blob' && INCLUDED(entry.path));
  const files = await Promise.all(
    entries.map(async ({ path, sha }) => {
      const response = await get(`https://raw.githubusercontent.com/${REPOSITORY}/${REVISION}/${path}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (gitBlobId(bytes) !== sha) throw new Error(`${path}: content does not match the pinned commit`);
      return { path, sha, bytes };
    }),
  );
  await rm(target, { recursive: true, force: true });
  for (const { path, bytes } of files) {
    await mkdir(dirname(join(target, path)), { recursive: true });
    await writeFile(join(target, path), bytes);
  }
  const manifest = {
    repository: `https://github.com/${REPOSITORY}`,
    revision: REVISION,
    license: 'Apache-2.0',
    gitBlobs: Object.fromEntries(files.map(({ path, sha }) => [path, sha]).sort()),
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Vendored ${files.length} files from ${REPOSITORY}@${REVISION}`);
}

async function check() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.revision !== REVISION) throw new Error('UPSTREAM.json names a different revision');
  const present = (await readdir(target, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(target, join(entry.parentPath, entry.name)))
    .filter((path) => path !== 'UPSTREAM.json');
  const paths = new Set([...present, ...Object.keys(manifest.gitBlobs)]);
  for (const path of paths) {
    const bytes = await readFile(join(target, path)).catch(() => null);
    if (!bytes || gitBlobId(bytes) !== manifest.gitBlobs[path]) throw new Error(`${path}: differs from upstream`);
  }
  console.log(`Vendored TinyASR matches ${REVISION} (${paths.size} files)`);
}

await (process.argv.includes('--check') ? check() : vendor());
