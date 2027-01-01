import { wordsToText } from '@voice/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { createService, hasFixture, readWav, recognize, responses } from './real-engine';

const service = createService();

describe.skipIf(!hasFixture('hindi'))('several languages', () => {
  const languages = ['en', 'hi', 'te', 'es'];
  beforeAll(async () => {
    await service.handle({ type: 'LOAD_MODEL', installed: languages, active: languages });
    expect(responses.at(-1)).toMatchObject({ type: 'MODEL_READY' });
  }, 120_000);

  it.each([
    ['short', 'en', /before friday/i],
    ['hindi', 'hi', /मौसम बहुत अच्छा है/],
    ['telugu', 'te', /శుక్రవారం లోపు కొత్త నివేదికను పంపండి/],
    ['spanish', 'es', /informe actualizado al equipo antes del viernes/i],
  ])('finds out that "%s" is %s, whatever it assumed first', async (name, language, expected) => {
    const { rate, samples } = readWav(name);
    for (const assumed of ['en', 'te']) {
      const transcript = await recognize(service, assumed, samples, rate);
      expect(transcript.language).toBe(language);
      expect(wordsToText(transcript.committed)).toMatch(expected);
    }
  });
});
