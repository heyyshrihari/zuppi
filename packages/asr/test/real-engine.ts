/* eslint-disable @typescript-eslint/require-await -- small stand-ins for asynchronous interfaces */
/**
 * The real engine with the real, checksum-verified model. The first run downloads the models (about 110 MB)
 * into `.fixtures`.
 * Speech comes from `pnpm fixtures`; without it (it needs macOS) the speech tests are skipped.
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Transcript, reduceTranscript, EMPTY_TRANSCRIPT, finishTranscript } from '@voice/core';
import { expect } from 'vitest';
import init, { Engine, LanguageDetector, engineVersion } from '../wasm/tinyasr.js';
import { ModelLoader } from '../src/model-loader';
import type { ModelStore } from '../src/model-store';
import type { AsrResponse } from '../src/protocol';
import { AsrService } from '../src/service';
import { supportsRelaxedSimd } from '../src/simd';

const root = join(import.meta.dirname, '../../..');
const fixtures = join(root, '.fixtures');
export const hasFixture = (name: string) => existsSync(join(fixtures, `${name}.wav`));
const models = join(fixtures, 'models');

const fileStore: ModelStore = {
  has: async (key) => existsSync(join(models, key)),
  get: async (key) =>
    existsSync(join(models, key)) ? Uint8Array.from(await readFile(join(models, key))).buffer : null,
  put: async (key, bytes) => {
    await mkdir(models, { recursive: true });
    await writeFile(join(models, key), new Uint8Array(bytes));
  },
  delete: async () => {},
  retainOnly: async () => {},
};

/** Reads the 16-bit mono WAV files `say` writes. */
export function readWav(name: string): { rate: number; samples: Float32Array<ArrayBuffer> } {
  const bytes = readFileSync(join(fixtures, `${name}.wav`));
  let rate = 0;
  for (let at = 12; at < bytes.length;) {
    const id = bytes.toString('latin1', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    if (id === 'fmt ') rate = bytes.readUInt32LE(at + 12);
    if (id === 'data') {
      const count = Math.min(size, bytes.length - at - 8) >> 1;
      return {
        rate,
        samples: Float32Array.from({ length: count }, (_, n) => bytes.readInt16LE(at + 8 + 2 * n) / 32768),
      };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('no audio data');
}

export const responses: AsrResponse[] = [];
let sessionId = 0;
export const createService = () =>
  new AsrService({
    loader: new ModelLoader({ store: fileStore }),
    post: (response) => responses.push(response),
    createEngine: async (asr, vad) => {
      const file = supportsRelaxedSimd() ? 'tinyasr_relaxed_bg.wasm' : 'tinyasr_bg.wasm';
      await init({ module_or_path: await readFile(join(root, 'packages/asr/wasm', file)) });
      return { engine: new Engine(asr, vad), version: engineVersion() };
    },
    createDetector: async (model, vad) => new LanguageDetector(model, vad),
  });

export async function recognize(
  target: AsrService,
  language: string,
  samples: Float32Array<ArrayBuffer>,
  sampleRate: number,
): Promise<Transcript> {
  responses.length = 0;
  sessionId += 1;
  await target.handle({ type: 'START_SESSION', sessionId, language, sampleRate });
  for (let at = 0; at < samples.length; at += 2048) {
    await target.handle({ type: 'AUDIO_CHUNK', sessionId, samples: samples.slice(at, at + 2048) });
  }
  await target.handle({ type: 'FINISH_SESSION', sessionId });
  expect(responses.at(-1)?.type).toBe('SESSION_FINISHED');
  const events = responses.flatMap((response) => (response.type === 'EVENTS' ? response.events : []));
  return finishTranscript(events.reduce(reduceTranscript, EMPTY_TRANSCRIPT));
}
