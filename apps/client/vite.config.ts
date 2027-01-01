import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';
import branding from '../../packages/core/branding.json' with { type: 'json' };
import { CSP_HEADER, CSP_META } from '../../packages/core/src/csp.ts';

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Puts the product name into the HTML files, and the security policy into production builds. */
function page(): Plugin {
  let production = false;
  return {
    name: 'page',
    configResolved(config) {
      production = config.command === 'build';
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html: html
          .replaceAll('%APP_NAME%', escapeHtml(branding.appName))
          .replaceAll('%APP_DESCRIPTION%', escapeHtml(branding.description)),
        tags: production
          ? [
              {
                tag: 'meta',
                attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_META },
                injectTo: 'head-prepend',
              },
            ]
          : [],
      }),
    },
    // Understood by Netlify and Cloudflare Pages; other hosts need the same headers configured.
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: [
          '/*',
          `  Content-Security-Policy: ${CSP_HEADER}`,
          '  Permissions-Policy: microphone=(self), camera=(), geolocation=(), display-capture=()',
          '  Referrer-Policy: no-referrer',
          '  X-Content-Type-Options: nosniff',
          '/assets/*',
          '  Cache-Control: public, max-age=31536000, immutable',
          '',
        ].join('\n'),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), page()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    // The security policy does not allow data: URLs.
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        indicator: resolve(import.meta.dirname, 'indicator.html'),
      },
    },
  },
});
