import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

/** Chromium with a microphone that plays a file. */
const withMicrophone = (file: string) => ({
  baseURL: 'http://localhost:4173',
  permissions: ['microphone', 'clipboard-read', 'clipboard-write'],
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${join(import.meta.dirname, '.fixtures', file)}`,
    ],
  },
});

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  // Recognition keeps one core busy per test; more at once could distort the timing.
  workers: 4,
  webServer: {
    command: 'pnpm --filter @voice/client preview',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'web',
      fullyParallel: true,
      testMatch: 'web.spec.ts',
      use: withMicrophone('microphone.wav'),
    },
    {
      name: 'languages',
      fullyParallel: true,
      testMatch: 'languages.spec.ts',
      use: withMicrophone('microphone-hindi.wav'),
    },
    ...(['firefox', 'webkit'] as const).map((browserName) => ({
      name: browserName,
      testMatch: 'compat.spec.ts',
      use: { baseURL: 'http://localhost:4173', browserName },
    })),
    { name: 'desktop', testMatch: 'desktop.spec.ts' },
  ],
});
