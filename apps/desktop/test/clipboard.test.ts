import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ClipboardHistory, MAX_CLIPBOARD_LENGTH } from '@voice/core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildNative } from '../native/build.mjs';
import { ClipboardMonitor } from '../src/clipboard-monitor';
import { type Pasteboard, openPasteboard } from '../src/pasteboard';

const TEXT = 'public.utf8-plain-text';

/** A clipboard in memory that counts how often its contents are read. */
class FakePasteboard implements Pasteboard {
  count = 1;
  content: { types: string[]; text: string | null } = { types: [], text: null };
  allowed = true;
  reads = 0;
  changeCount = () => this.count;
  canReadSilently = () => this.allowed;
  types = () => this.content.types;
  readText = () => {
    this.reads += 1;
    return this.content.text;
  };
  copy(text: string, ...marks: string[]) {
    this.count += 1;
    this.content = { types: [TEXT, ...marks], text };
  }
}

describe('ClipboardMonitor', () => {
  let pasteboard: FakePasteboard;
  let history: ClipboardHistory;
  let onChange: ReturnType<typeof vi.fn<() => void>>;
  let monitor: ClipboardMonitor;
  const previews = () => history.entries.map((entry) => entry.preview);
  const wait = (ms = 500) => vi.advanceTimersByTime(ms);

  beforeEach(() => {
    vi.useFakeTimers();
    pasteboard = new FakePasteboard();
    history = new ClipboardHistory();
    onChange = vi.fn();
    monitor = new ClipboardMonitor(pasteboard, history, onChange);
  });
  afterEach(() => {
    monitor.dispose();
    vi.useRealTimers();
  });

  it('records what is on the clipboard at start and every copy after it', () => {
    pasteboard.copy('before');
    monitor.setEnabled(true);
    pasteboard.copy('after');
    wait();
    expect(previews()).toEqual(['after', 'before']);
  });

  it('reads once per change and reports only changes', () => {
    monitor.setEnabled(true);
    pasteboard.copy('text');
    wait();
    onChange.mockClear();
    wait(60_000);
    expect(pasteboard.reads).toBe(1);
    expect(onChange).not.toHaveBeenCalled();
    // The same text again changes the count but not the history.
    pasteboard.copy('text');
    wait();
    expect(onChange).not.toHaveBeenCalled();
    expect(previews()).toEqual(['text']);
  });

  it('waits for the text of an app that has only cleared the clipboard so far', () => {
    monitor.setEnabled(true);
    pasteboard.count += 1;
    pasteboard.content = { types: [], text: null };
    wait(1000);
    // Writing after clearing does not change the count.
    pasteboard.content = { types: [TEXT], text: 'late' };
    wait();
    expect(previews()).toEqual(['late']);
  });

  it('waits for a text that was announced but not written yet', () => {
    monitor.setEnabled(true);
    pasteboard.count += 1;
    pasteboard.content = { types: [TEXT], text: null };
    wait(1000);
    expect(previews()).toEqual([]);
    // The count stays the same.
    pasteboard.content = { types: [TEXT], text: 'late' };
    wait();
    expect(previews()).toEqual(['late']);
  });

  it('stops waiting for an announced text that never comes', () => {
    monitor.setEnabled(true);
    pasteboard.count += 1;
    pasteboard.content = { types: [TEXT], text: null };
    wait(60_000);
    expect(pasteboard.reads).toBeLessThanOrEqual(4);
  });

  it('stops looking at a clipboard that stays empty', () => {
    monitor.setEnabled(true);
    const types = vi.spyOn(pasteboard, 'types');
    pasteboard.count += 1;
    wait(60_000);
    expect(types.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it('does not read images, marked secrets or transient contents', () => {
    monitor.setEnabled(true);
    pasteboard.copy('hunter2', 'org.nspasteboard.ConcealedType');
    wait();
    pasteboard.copy('temporary', 'org.nspasteboard.TransientType');
    wait();
    pasteboard.count += 1;
    pasteboard.content = { types: ['public.png'], text: null };
    wait();
    expect(pasteboard.reads).toBe(0);
    expect(previews()).toEqual([]);
  });

  it('shows no current entry while something else is on the clipboard', () => {
    monitor.setEnabled(true);
    pasteboard.copy('text');
    wait();
    expect(monitor.snapshot().currentId).not.toBeNull();
    pasteboard.count += 1;
    pasteboard.content = { types: ['public.png'], text: null };
    wait();
    expect(monitor.snapshot()).toMatchObject({ currentId: null, entries: [{ preview: 'text' }] });
  });

  it('ignores enormous texts', () => {
    monitor.setEnabled(true);
    pasteboard.copy('x'.repeat(MAX_CLIPBOARD_LENGTH + 1));
    wait();
    expect(previews()).toEqual([]);
  });

  it('reads nothing while macOS would ask, and catches up when allowed', () => {
    pasteboard.allowed = false;
    pasteboard.copy('waiting');
    monitor.setEnabled(true);
    wait(5000);
    expect(pasteboard.reads).toBe(0);
    expect(monitor.snapshot().status).toBe('blocked');
    onChange.mockClear();
    wait(5000);
    expect(onChange).not.toHaveBeenCalled();
    pasteboard.allowed = true;
    wait();
    expect(monitor.snapshot()).toMatchObject({ status: 'on', entries: [{ preview: 'waiting' }] });
  });

  it('pauses while locked and picks up the last copy afterwards', () => {
    monitor.setEnabled(true);
    monitor.setPaused(true);
    expect(vi.getTimerCount()).toBe(0);
    pasteboard.copy('from another device');
    wait(5000);
    expect(previews()).toEqual([]);
    monitor.setPaused(false);
    expect(previews()).toEqual(['from another device']);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('erases and stops when turned off, and leaves no timer behind', () => {
    pasteboard.copy('text');
    monitor.setEnabled(true);
    monitor.setEnabled(false);
    expect(monitor.snapshot()).toEqual({ status: 'off', entries: [], currentId: null });
    expect(vi.getTimerCount()).toBe(0);
    monitor.setPaused(false);
    expect(vi.getTimerCount()).toBe(0);
    monitor.setEnabled(true);
    monitor.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not bring back the current text after clearing', () => {
    pasteboard.copy('secret');
    monitor.setEnabled(true);
    monitor.clear();
    wait(5000);
    expect(previews()).toEqual([]);
    pasteboard.copy('secret');
    wait();
    expect(previews()).toEqual(['secret']);
  });
});

/** The native module against a real pasteboard: a private one, so the user's clipboard is not touched. */
describe.runIf(process.platform === 'darwin')('native pasteboard', () => {
  const name = `test-${randomUUID()}`;
  const directory = mkdtempSync(join(tmpdir(), 'pasteboard-'));
  let pasteboard: Pasteboard;
  const script = (code: string, ...args: string[]) =>
    execFileSync('osascript', [
      ...['-l', 'JavaScript', '-e'],
      `ObjC.import('AppKit'); function run(argv) { const board = $.NSPasteboard.pasteboardWithName(argv[0]); ${code} }`,
      name,
      ...args,
    ]);
  const copy = (text: string) =>
    script(
      `board.clearContents; board.setStringForType(JSON.parse(argv[1]), 'public.utf8-plain-text');`,
      JSON.stringify(text),
    );

  beforeAll(() => {
    buildNative('pasteboard', join(directory, 'pasteboard.node'));
    pasteboard = openPasteboard(join(directory, 'pasteboard.node'), name);
  });
  afterAll(() => {
    script('board.releaseGlobally;');
    rmSync(directory, { recursive: true });
  });

  it('sees copies of other processes and returns their text unchanged', () => {
    const before = pasteboard.changeCount();
    const text = 'two\nlines\t👩‍👩‍👧‍👦 🇮🇳 నమస్కారం नमस्ते 你好 é "quotes" \\ end';
    copy(text);
    expect(pasteboard.changeCount()).toBeGreaterThan(before);
    expect(pasteboard.canReadSilently()).toBe(true);
    expect(pasteboard.types()).toContain(TEXT);
    expect(pasteboard.readText()).toBe(text);
    script('board.clearContents;');
    expect(pasteboard.types()).toEqual([]);
    expect(pasteboard.readText()).toBeNull();
  });

  it('feeds the monitor, which respects the mark for secrets', () => {
    const history = new ClipboardHistory();
    const monitor = new ClipboardMonitor(pasteboard, history, () => {});
    copy('visible');
    monitor.setEnabled(true);
    script(
      `board.clearContents; board.setStringForType('hunter2', 'public.utf8-plain-text'); board.setStringForType('', 'org.nspasteboard.ConcealedType');`,
    );
    monitor.check();
    monitor.dispose();
    expect(history.entries.map((entry) => entry.preview)).toEqual(['visible']);
    expect(history.currentId).toBeNull();
  });

  it('checks for changes in a few microseconds', () => {
    const start = performance.now();
    for (let n = 0; n < 10_000; n++) pasteboard.changeCount();
    expect((performance.now() - start) / 10_000).toBeLessThan(0.1);
  });
});
