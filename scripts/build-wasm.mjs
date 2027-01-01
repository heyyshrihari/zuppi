// Builds rust/tinyasr-wasm and regenerates packages/asr/wasm. Needs rustup and the matching wasm-bindgen CLI.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const crate = join(root, 'rust/tinyasr-wasm');
const out = join(root, 'packages/asr/wasm');
const env = { ...process.env, PATH: [join(homedir(), '.cargo/bin'), process.env.PATH].join(delimiter) };

// The same crate for browsers with and without relaxed SIMD (about 25% faster). The JavaScript glue is identical.
const VARIANTS = [
  { features: '+simd128', file: 'tinyasr_bg.wasm' },
  { features: '+simd128,+relaxed-simd', file: 'tinyasr_relaxed_bg.wasm' },
];

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: crate, env, stdio: 'inherit', ...options });
  if (result.error || result.status !== 0) {
    console.error(`Failed: ${command} ${args.join(' ')}${result.error ? ` (${result.error.message})` : ''}`);
    process.exit(1);
  }
}

const wanted = /wasm-bindgen = "=([\d.]+)"/.exec(readFileSync(join(crate, 'Cargo.toml'), 'utf8'))[1];
const found = spawnSync('wasm-bindgen', ['--version'], { env }).stdout?.toString().trim().split(' ')[1];
if (found !== wanted) {
  console.error(`wasm-bindgen CLI ${wanted} is required (found ${found ?? 'none'}). Install it with:`);
  console.error(`  cargo install wasm-bindgen-cli --version ${wanted} --locked`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
const staging = join(crate, 'target/bindgen');
for (const [index, { features, file }] of VARIANTS.entries()) {
  const targetDir = join(crate, 'target', features.replaceAll('+', '').replaceAll(',', '-'));
  const rustflags = [
    `-Ctarget-feature=${features}`,
    // Keep local paths out of the published binary. The last match wins, so the longer path comes last.
    `--remap-path-prefix=${homedir()}=/home`,
    `--remap-path-prefix=${root}=/src`,
  ];
  run('cargo', ['build', '--release', '--locked', '--target-dir', targetDir], {
    env: { ...env, CARGO_ENCODED_RUSTFLAGS: rustflags.join('\x1f') },
  });
  const wasm = join(targetDir, 'wasm32-unknown-unknown/release/tinyasr_wasm.wasm');
  run('wasm-bindgen', ['--target', 'web', '--out-dir', staging, '--out-name', 'tinyasr', wasm]);
  if (index === 0) {
    for (const glue of ['tinyasr.js', 'tinyasr.d.ts']) copyFileSync(join(staging, glue), join(out, glue));
  } else if (!readFileSync(join(staging, 'tinyasr.js')).equals(readFileSync(join(out, 'tinyasr.js')))) {
    throw new Error(`${file} needs different JavaScript glue`);
  }
  const binary = readFileSync(join(staging, 'tinyasr_bg.wasm'));
  if ([homedir(), basename(dirname(root))].some((name) => binary.includes(name))) {
    throw new Error(`${file} contains a path of this computer`);
  }
  copyFileSync(join(staging, 'tinyasr_bg.wasm'), join(out, file));
  console.log(`${file}: ${(statSync(join(out, file)).size / 1024).toFixed(0)} KiB`);
}
