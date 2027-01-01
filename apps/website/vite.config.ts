import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Plugin, defineConfig } from 'vite';
import branding from '../../packages/core/branding.json' with { type: 'json' };
import vercel from '../../vercel.json' with { type: 'json' };

const PORT = 4174;
/** Vercel names the public address while it builds. Link previews need complete addresses. */
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = host ? `https://${host}` : `http://localhost:${PORT}`;

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Fills in the name of the product and the addresses. */
const page: Plugin = {
  name: 'page',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html
        .replace('%FOOTER%', () => readFileSync(resolve(import.meta.dirname, 'footer.html'), 'utf8').trim())
        .replaceAll('%APP_NAME%', escapeHtml(branding.appName))
        .replaceAll('%TAGLINE%', escapeHtml(branding.tagline))
        .replaceAll('%REPOSITORY%', escapeHtml(branding.homepage))
        .replaceAll('%FILES%', escapeHtml(`${branding.homepage}/releases/latest/download/${branding.appName}`))
        .replaceAll('%SITE%', escapeHtml(site)),
  },
  /** For search engines. The app under /try is left out: it is a part of the page. */
  generateBundle() {
    const files = {
      'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`,
      'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${site}/</loc></url>\n  <url><loc>${site}/privacy/</loc></url>\n</urlset>\n`,
    };
    for (const [fileName, source] of Object.entries(files)) this.emitFile({ type: 'asset', fileName, source });
  },
};

/** The same headers as in production, so that the tests notice what they block. */
const headers: Plugin = {
  name: 'headers',
  configurePreviewServer(server) {
    server.middlewares.use((request, response, next) => {
      const path = request.url!.split('?')[0]!;
      for (const rule of vercel.headers) {
        if (!new RegExp(`^${rule.source}$`).test(path)) continue;
        for (const { key, value } of rule.headers) response.setHeader(key, value);
      }
      next();
    });
  },
};

export default defineConfig({
  // A missing page is an error, not the start page.
  appType: 'mpa',
  plugins: [page, headers],
  server: { port: 5174, strictPort: true },
  preview: { port: PORT, strictPort: true },
  // The security policy does not allow data: URLs.
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: ['index.html', 'privacy/index.html', '404.html'].map((name) => resolve(import.meta.dirname, name)),
    },
  },
});
