import { wordsToText } from '@voice/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { createService, hasFixture, readWav, recognize, responses } from './real-engine';

const service = createService();
const transcribe = async (samples: Float32Array<ArrayBuffer>, sampleRate: number) =>
  wordsToText((await recognize(service, 'en', samples, sampleRate)).committed);

/** The words alone: punctuation and case may change with the model. */
const plain = (text: string) => text.toLowerCase().replace(/[^a-z ]/g, '');

beforeAll(async () => {
  await service.handle({ type: 'LOAD_MODEL', installed: ['en'], active: ['en'] });
  expect(responses.at(-1)).toMatchObject({ type: 'MODEL_READY', languages: ['en'] });
}, 120_000);

it('stays silent for silence and quiet noise', async () => {
  expect(await transcribe(new Float32Array(48_000 * 3), 48_000)).toBe('');
  const noise = Float32Array.from({ length: 48_000 * 3 }, (_, n) => 0.002 * Math.sin(n * n));
  expect(await transcribe(noise, 48_000)).toBe('');
});

describe.skipIf(!hasFixture('short'))('synthetic speech', () => {
  it.each([
    ['short', 'please send the updated project report to the marketing team before friday'],
    ['pauses', 'i will review the design today then we can discuss the budget tomorrow morning'],
    ['fast', 'the quick brown fox jumps over the lazy dog and then it runs back across the field to find its friends'],
    ['slow', 'the meeting starts at noon in the main conference room'],
    [
      'paragraph',
      'good morning everyone today i want to talk about our plans for the next quarter first we need to improve the speed of the application because customers have complained about slow loading times second we should write better documentation so that new developers can start quickly',
    ],
  ])('transcribes %s', async (name, expected) => {
    const { rate, samples } = readWav(name);
    const text = await transcribe(samples, rate);
    expect(plain(text)).toBe(expected);
    expect(text).toMatch(/^[A-Z].*[.?!]$/);
  });

  it('starts clean after a cancelled session', async () => {
    const { rate, samples } = readWav('short');
    // A number of its own, higher than any the other tests use.
    const sessionId = 1000;
    await service.handle({ type: 'START_SESSION', sessionId, language: 'en', sampleRate: rate });
    await service.handle({ type: 'AUDIO_CHUNK', sessionId, samples: samples.slice(0, 96_000) });
    await service.handle({ type: 'CANCEL_SESSION', sessionId });
    expect(plain(await transcribe(samples, rate))).toMatch(/^please send .* before friday$/);
  });
});
