import { extname, join, normalize, sep } from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gz': 'application/gzip',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

/** Maps a request to a bundled file, or null if it points outside the bundle or at an unknown type of file. */
export function resolveBundledFile(root: string, url: string): { path: string; mimeType: string } | null {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch {
    return null;
  }
  const path = normalize(join(root, pathname));
  const mimeType = MIME_TYPES[extname(path)];
  if (!path.startsWith(root + sep) || path.includes('\0') || !mimeType) return null;
  return { path, mimeType };
}
