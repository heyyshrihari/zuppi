import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../../../packages/asr/src/registry';
import { verdictFor, wordsOf } from '../src/race';
import { CLIPS, clipAt, loudness, spokenSeconds } from '../src/voice';

describe('the race', () => {
  it('compares words, not commas, capitals or the kind of apostrophe', () => {
    expect(wordsOf('I’m late. Please start, and I’ll join!')).toEqual(wordsOf("i'm LATE please start and ill join"));
    expect(wordsOf('  ')).toEqual([]);
  });

  it('is honest when the visitor was faster', () => {
    expect(verdictFor(4.94)).toBe('4.9 s. Faster than the voice. We are impressed.');
    expect(verdictFor(6)).toBe('6.0 s. Close. Now imagine a whole email.');
    expect(verdictFor(18.5)).toBe('18.5 s. The voice was done 12.8 s ago.');
  });
});

describe('the recording', () => {
  it('has one sentence after the other, with a pause of one to two seconds or a little more', () => {
    for (const [index, clip] of CLIPS.entries()) {
      expect(clip.start).toBe(index === 0 ? 0 : CLIPS[index - 1]!.end);
      expect(clip.voice + spokenSeconds(clip)).toBeLessThan(clip.copied);
      expect(clip.end - clip.copied).toBeCloseTo(2, 1);
      expect(clipAt(clip.start)).toBe(clip);
      expect(clipAt(clip.end - 0.01)).toBe(clip);
    }
  });

  it('is in every language of the app, in the order of the buttons', () => {
    expect(CLIPS.map(({ language }) => language)).toEqual(LANGUAGES.map(({ code }) => code));
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const buttons = [...page.slice(page.indexOf('class="tongues"')).matchAll(/aria-pressed="\w+"(?: lang="(\w+)")?/g)];
    expect(buttons.map(([, language]) => language ?? 'en')).toEqual(CLIPS.map(({ language }) => language));
  });

  it.each(CLIPS)('knows how loud the sentence in $language is', (clip) => {
    expect(loudness(clip, -1)).toBe(0);
    expect(loudness(clip, spokenSeconds(clip) + 1)).toBe(0);
    expect(Math.max(...clip.levels)).toBe(1);
    expect(Math.min(...clip.levels)).toBeGreaterThanOrEqual(0);
  });
});
