import { app } from 'electron';

export const SCHEME = 'app';
const DEV_SERVER = app.isPackaged ? undefined : process.env.DEV_SERVER_URL;

/** Where the renderer is served from: the bundled files, or the Vite server during development. */
export const APP_ORIGIN = DEV_SERVER ? new URL(DEV_SERVER).origin : `${SCHEME}://bundle`;

export const pageUrl = (page: string): string => `${APP_ORIGIN}/${page}`;

/** Node does not compute origins of custom schemes, so compare prefixes. */
export const isAppUrl = (url: string): boolean => url === APP_ORIGIN || url.startsWith(`${APP_ORIGIN}/`);
