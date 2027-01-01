import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

/** Chromium with a microphone that plays a file. */
const withMicrophone = (file: string, port = 4173) => ({
  baseURL: `http://localhost:${port}`,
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
  // On GitHub, failures also appear next to the check, where everyone can read them.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  // Recognition keeps one core busy per test; more at once could distort the timing.
  workers: 4,
  webServer: (
    [
      ['client', 4173],
      ['website', 4174],
    ] as const
  ).map(([name, port]) => ({
    command: `pnpm --filter @voice/${name} preview`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  })),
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
    {
      name: 'website',
      fullyParallel: true,
      testMatch: 'website.spec.ts',
      use: { baseURL: 'http://localhost:4174' },
    },
    { name: 'try', testMatch: 'try.spec.ts', use: withMicrophone('microphone.wav', 4174) },
    { name: 'desktop', testMatch: 'desktop.spec.ts' },
  ],
});
