export interface Word {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  /** Written without a space before it. */
  readonly join: boolean;
}

/** TinyASR's events, independent of the engine binding. */
export type AsrEvent =
  | { readonly type: 'commit'; readonly words: readonly Word[] }
  | { readonly type: 'replace'; readonly words: readonly Word[] }
  | { readonly type: 'partial'; readonly open: readonly Word[]; readonly tail: readonly Word[] }
  /** The recording is in another language than assumed. Everything so far is void and will be recognized again. */
  | { readonly type: 'language'; readonly language: string }
  | { readonly type: 'eou'; readonly at: number; readonly probability: number };

export interface Transcript {
  readonly committed: readonly Word[];
  /** Provisional words. Every partial event replaces them; they are never part of the final text. */
  readonly partial: readonly Word[];
  /** The detected language, or null while there is nothing to detect. */
  readonly language: string | null;
}

export const EMPTY_TRANSCRIPT: Transcript = Object.freeze({ committed: [], partial: [], language: null });

export function reduceTranscript(transcript: Transcript, event: AsrEvent): Transcript {
  switch (event.type) {
    case 'commit':
      return event.words.length === 0
        ? transcript
        : { ...transcript, committed: [...transcript.committed, ...event.words] };
    case 'replace':
      return { ...transcript, committed: event.words };
    case 'partial':
      return { ...transcript, partial: [...event.open, ...event.tail] };
    case 'language':
      return event.language === transcript.language
        ? transcript
        : { committed: [], partial: [], language: event.language };
    case 'eou':
      return transcript;
  }
}

/** Closes the transcript: whatever the engine did not commit by the end is dropped. */
export function finishTranscript(transcript: Transcript): Transcript {
  return { ...transcript, partial: [] };
}

export function wordsToText(words: readonly Word[]): string {
  let text = '';
  for (const word of words) {
    const glued = word.join || text === '' || text.endsWith('\n');
    text += glued ? word.text : ` ${word.text}`;
  }
  return text.trim();
}
