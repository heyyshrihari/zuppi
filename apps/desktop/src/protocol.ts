import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CSP_HEADER } from '@voice/core';
import { type Session, protocol } from 'electron';
import { resolveBundledFile } from './files';
import { SCHEME } from './origin';

const ROOT = join(__dirname, 'renderer');

/** Must run before the app is ready. */
export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  ]);
}

export function serveBundledFiles(session: Session): void {
  session.protocol.handle(SCHEME, async (request) => {
    const file = request.method === 'GET' ? resolveBundledFile(ROOT, request.url) : null;
    const body = file && (await readFile(file.path).catch(() => null));
    if (!file || !body) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(body), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Security-Policy': CSP_HEADER,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}
