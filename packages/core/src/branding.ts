import branding from '../branding.json' with { type: 'json' };

/**
 * The single source of the product name. Change `branding.json` to rename the app everywhere: windows, menus, web page
 * and installers. `appId` deliberately does not contain the name: it locates user data, so it must never change after
 * the first release.
 */
export const BRANDING: Readonly<typeof branding> = Object.freeze(branding);
export const APP_NAME = branding.appName;
/** The name of the program on Linux. `electron-builder.config.cjs` derives the same one. */
export const LINUX_NAME = APP_NAME.toLowerCase().replace(/[^a-z\d]+/g, '-');
