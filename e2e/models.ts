import { join } from 'node:path';
import type { Page } from '@playwright/test';

const directory = join(import.meta.dirname, '../.fixtures/models');

export const MODEL_FILES: Record<string, string> = {
  'en-es-it-pt.tzf.gz': '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20',
  'hi-mr-ur.tzf.gz': 'e3e961db0dfb0fc7508b70015280a1e7aae97d5a458840ca08b7d475e59a94ed',
  'silero_vad.onnx.gz': '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
  'tinylid.bin.gz': '40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876',
};

/** Serves the models from `.fixtures/models`, which the engine tests fill. Returns the names of the downloads so far. */
export async function serveModels(page: Page): Promise<() => string[]> {
  const downloads: string[] = [];
  await page.route('https://huggingface.co/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1)!;
    downloads.push(name);
    return route.fulfill({
      path: join(directory, MODEL_FILES[name]!),
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  return () => downloads;
}
