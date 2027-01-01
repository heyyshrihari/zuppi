export const HISTORY_SIZE = 5;
const PREVIEW_LENGTH = 300;

interface Entry {
  readonly id: number;
  readonly text: string;
  readonly copiedAt: number;
}

/** What the interface gets to see of an entry. */
export interface HistoryEntry {
  readonly id: number;
  /** The beginning of the text. */
  readonly preview: string;
  readonly characters: number;
  readonly lines: number;
  /** When it was last put on the clipboard, in milliseconds since 1970. */
  readonly copiedAt: number;
}

/**
 * - `blocked`: macOS would ask the user at every read, so nothing is read.
 * - `unsupported`: this system has no clipboard monitoring.
 */
export type HistoryStatus = 'on' | 'off' | 'blocked' | 'unsupported';

export interface HistorySnapshot {
  readonly status: HistoryStatus;
  /** Newest first. */
  readonly entries: readonly HistoryEntry[];
  /** The entry that is on the clipboard now. */
  readonly currentId: number | null;
}

export const NO_HISTORY: HistorySnapshot = Object.freeze({ status: 'unsupported', entries: [], currentId: null });

function describe({ id, text, copiedAt }: Entry): HistoryEntry {
  const start = text.trimStart().slice(0, PREVIEW_LENGTH);
  return {
    id,
    // Never half an emoji at the end.
    preview: start.replace(/[\uD800-\uDBFF]$/, ''),
    characters: text.length,
    lines: text.split(/\r\n|\r|\n/).length,
    copiedAt,
  };
}

/** The most recently copied texts, newest first. Lives in memory only. */
export class ClipboardHistory {
  #entries: readonly Entry[] = [];
  #currentId: number | null = null;
  #lastId = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /** Records the text that is on the clipboard now. Returns whether anything changed. */
  add(text: string): boolean {
    if (text.trim() === '') return this.setNoCurrent();
    const [newest] = this.#entries;
    if (newest?.text === text && this.#currentId === newest.id) return false;
    const known = this.#entries.find((other) => other.text === text);
    const entry = { id: known?.id ?? ++this.#lastId, text, copiedAt: this.now() };
    this.#entries = [entry, ...this.#entries.filter((other) => other !== known)].slice(0, HISTORY_SIZE);
    this.#currentId = entry.id;
    return true;
  }

  /** The clipboard holds something that is not in the history, such as an image. */
  setNoCurrent(): boolean {
    if (this.#currentId === null) return false;
    this.#currentId = null;
    return true;
  }

  textOf(id: number): string | null {
    return this.#entries.find((entry) => entry.id === id)?.text ?? null;
  }

  clear(): void {
    this.#entries = [];
    this.#currentId = null;
  }

  get entries(): readonly HistoryEntry[] {
    return this.#entries.map(describe);
  }

  get currentId(): number | null {
    return this.#currentId;
  }
}
