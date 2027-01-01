import { beforeEach, describe, expect, it } from 'vitest';
import { ClipboardHistory, HISTORY_SIZE } from '../src/clipboard-history';

let history: ClipboardHistory;
const previews = () => history.entries.map((entry) => entry.preview);
beforeEach(() => void (history = new ClipboardHistory()));

describe('ClipboardHistory', () => {
  it('stores the first text as the current one', () => {
    expect(history.add('first')).toBe(true);
    expect(previews()).toEqual(['first']);
    expect(history.currentId).toBe(history.entries[0]!.id);
  });

  it('lists the newest first and keeps the earlier ones', () => {
    for (const text of ['one', 'two', 'three']) history.add(text);
    expect(previews()).toEqual(['three', 'two', 'one']);
  });

  it('keeps five and drops the oldest', () => {
    for (let n = 1; n <= 6; n++) history.add(`text ${n}`);
    expect(HISTORY_SIZE).toBe(5);
    expect(previews()).toEqual(['text 6', 'text 5', 'text 4', 'text 3', 'text 2']);
  });

  it('ignores the same text twice in a row', () => {
    history.add('same');
    expect(history.add('same')).toBe(false);
    expect(previews()).toEqual(['same']);
  });

  it('moves a text that is copied again to the top, with the same identity', () => {
    for (const text of ['a', 'b', 'c']) history.add(text);
    const id = history.entries[2]!.id;
    history.add('a');
    expect(previews()).toEqual(['a', 'c', 'b']);
    expect(history.currentId).toBe(id);
  });

  it('does not store blank text', () => {
    history.add('kept');
    for (const text of ['', ' ', '\n\t']) history.add(text);
    expect(previews()).toEqual(['kept']);
    expect(history.currentId).toBeNull();
  });

  it.each([
    'line one\nline two\r\n\tindented\n\nend\n',
    '👩‍👩‍👧‍👦 🇮🇳 నమస్కారం नमस्ते 你好 مرحبا é \u0000 \u2028 "<b>&amp;</b>"',
    '  spaces around  ',
  ])('keeps %j exactly', (text) => {
    history.add(text);
    expect(history.textOf(history.currentId!)).toBe(text);
  });

  it('describes long texts by a short preview that never ends in half an emoji', () => {
    history.add('x'.repeat(299) + '😀'.repeat(1000));
    const [entry] = history.entries;
    expect(entry!.preview).toBe('x'.repeat(299));
    expect(entry).toMatchObject({ characters: 2299, lines: 1 });
    expect(entry).not.toHaveProperty('text');
    history.add('a\nb\r\nc');
    expect(history.entries[0]!.lines).toBe(3);
  });

  it('forgets everything when cleared, and never reuses an identity', () => {
    history.add('secret');
    const id = history.currentId!;
    history.clear();
    expect(history.entries).toEqual([]);
    expect(history.textOf(id)).toBeNull();
    history.add('new');
    expect(history.currentId).not.toBe(id);
  });
});

it('remembers when a text was last copied', () => {
  let now = 1000;
  const history = new ClipboardHistory(() => now);
  history.add('first');
  history.add('second');
  now = 5000;
  history.add('first');
  expect(history.entries.map(({ preview, copiedAt }) => [preview, copiedAt])).toEqual([
    ['first', 5000],
    ['second', 1000],
  ]);
});
