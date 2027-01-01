import { describe, expect, it } from 'vitest';
import {
  type AsrEvent,
  EMPTY_TRANSCRIPT,
  type Word,
  finishTranscript,
  reduceTranscript,
  wordsToText,
} from '../src/transcript';

const words = (text: string): Word[] => text.split(' ').map((t, i) => ({ text: t, start: i, end: i + 1, join: false }));
const run = (...events: AsrEvent[]) => events.reduce(reduceTranscript, EMPTY_TRANSCRIPT);

describe('transcript reducer', () => {
  it('appends commits once and in order', () => {
    const transcript = run({ type: 'commit', words: words('Hello there.') }, { type: 'commit', words: words('Bye.') });
    expect(wordsToText(transcript.committed)).toBe('Hello there. Bye.');
  });

  it('replaces partial words instead of accumulating them', () => {
    const transcript = run(
      { type: 'partial', open: [], tail: words('hel') },
      { type: 'partial', open: words('Hello'), tail: words('the') },
      { type: 'partial', open: words('Hello there'), tail: [] },
    );
    expect(wordsToText(transcript.partial)).toBe('Hello there');
    expect(transcript.committed).toEqual([]);
  });

  it('does not repeat words that move from partial to committed', () => {
    const transcript = run(
      { type: 'partial', open: words('Hello there'), tail: [] },
      { type: 'commit', words: words('Hello there.') },
      { type: 'partial', open: [], tail: [] },
    );
    expect(wordsToText([...transcript.committed, ...transcript.partial])).toBe('Hello there.');
  });

  it('lets a replacement supersede all committed words', () => {
    const transcript = run(
      { type: 'commit', words: words('one') },
      { type: 'commit', words: words('two') },
      { type: 'replace', words: words('One two.') },
    );
    expect(wordsToText(transcript.committed)).toBe('One two.');
  });

  it('starts over when the recording turns out to be in another language', () => {
    const english = run({ type: 'language', language: 'en' }, { type: 'commit', words: words('Ash mossum') });
    expect(reduceTranscript(english, { type: 'language', language: 'en' })).toBe(english);
    expect(reduceTranscript(english, { type: 'language', language: 'hi' })).toEqual({
      committed: [],
      partial: [],
      language: 'hi',
    });
  });

  it('ignores end-of-utterance diagnostics', () => {
    const before = run({ type: 'commit', words: words('one') });
    expect(reduceTranscript(before, { type: 'eou', at: 1, probability: 0.9 })).toBe(before);
  });

  it('drops leftover partial words at the end', () => {
    const transcript = finishTranscript(
      run({ type: 'commit', words: words('Done.') }, { type: 'partial', open: words('maybe'), tail: words('not') }),
    );
    expect(transcript.partial).toEqual([]);
    expect(wordsToText(transcript.committed)).toBe('Done.');
  });

  it('honours words written without a space', () => {
    expect(wordsToText([...words('foo'), { text: 'bar', start: 1, end: 2, join: true }])).toBe('foobar');
    expect(wordsToText([])).toBe('');
  });
});
