const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const branding = require('../../packages/core/branding.json');

// Without a certificate the app is signed ad hoc: fine on the machine that built it, not for distribution.
const signed = Boolean(process.env.CSC_LINK || process.env.CSC_NAME);

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: branding.appId,
  productName: branding.appName,
  directories: { output: 'release', buildResources: 'build' },
  extraMetadata: branding.homepage ? { homepage: branding.homepage } : {},
  files: ['dist/**', 'package.json', '!node_modules'],
  // Native code cannot be loaded from inside the archive.
  asarUnpack: ['dist/native/**'],
  extraResources: ['LICENSE', 'THIRD_PARTY_NOTICES.md'].map((file) => ({ from: `../../${file}`, to: file })),
  // Without a version, so that links to the latest release never change.
  artifactName: '${productName}-${os}.${ext}',
  electronLanguages: ['en'],
  /** Electron's template claims permissions this app never uses. Runs before signing. */
  afterPack({ electronPlatformName, appOutDir }) {
    if (electronPlatformName !== 'darwin') return;
    const plist = join(appOutDir, `${branding.appName}.app/Contents/Info.plist`);
    for (const key of [
      'NSCameraUsageDescription',
      'NSAudioCaptureUsageDescription',
      'NSBluetoothAlwaysUsageDescription',
      'NSBluetoothPeripheralUsageDescription',
    ]) {
      // The universal app is merged from two that were cleaned already.
      try {
        execFileSync('plutil', ['-remove', key, plist], { stdio: 'ignore' });
      } catch {
        // Already gone.
      }
    }
  },
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,
  },
  mac: {
    category: 'public.app-category.productivity',
    // One app for Apple and Intel chips: a website cannot tell which one a visitor has.
    target: [{ target: 'dmg', arch: 'universal' }],
    // Compiled for both already.
    x64ArchFiles: '**/native/*.node',
    icon: 'build/icon.png',
    identity: signed ? undefined : '-',
    hardenedRuntime: signed,
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.plist',
    notarize: signed,
    extendInfo: {
      NSMicrophoneUsageDescription: `${branding.appName} listens while you dictate and turns your speech into text on this Mac.`,
    },
  },
  dmg: { title: branding.appName },
  win: {
    icon: 'build/icon.png',
    // Windows on ARM runs it as well.
    target: [{ target: 'nsis', arch: 'x64' }],
  },
  // One click, for the current user, without administrator rights.
  nsis: { oneClick: true, perMachine: false },
  linux: {
    executableName: branding.appName.toLowerCase().replace(/[^a-z\d]+/g, '-'),
    icon: 'build/icon.png',
    category: 'Utility',
    synopsis: branding.description,
    maintainer: `${branding.appName} contributors`,
    target: [
      { target: 'AppImage', arch: 'x64' },
      // Debian packages have to name a homepage.
      ...(branding.homepage ? [{ target: 'deb', arch: 'x64' }] : []),
    ],
  },
};
