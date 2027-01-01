import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const headers = createRequire(import.meta.url)('node-api-headers').include_dir;

/**
 * Compiles a native module, `pasteboard` or `glass`, with the compiler of Apple's Command Line Tools. Node-API is the same in every version of
 * Node.js and Electron, so the module does not depend on either.
 */
export function buildNative(name, output) {
  mkdirSync(dirname(output), { recursive: true });
  execFileSync(
    'xcrun',
    [
      'clang',
      ...['-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=13.0'],
      ...['-bundle', '-undefined', 'dynamic_lookup', '-framework', 'AppKit'],
      ...['-fobjc-arc', '-Os', '-Wall', '-Wextra', '-Werror', '-DNAPI_VERSION=8', `-I${headers}`],
      ...['-o', output, join(import.meta.dirname, `${name}.m`)],
    ],
    { stdio: 'inherit' },
  );
}
