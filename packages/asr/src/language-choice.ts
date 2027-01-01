import type { LanguageCode } from './registry';

export interface Detection {
  readonly language: LanguageCode;
  /** How likely it is among the possible languages. */
  readonly probability: number;
  /** Seconds of speech, without pauses, that it is based on. */
  readonly speechSeconds: number;
}

/**
 * When to listen for the language, and how sure the answer has to be: the less speech, the surer. The values are those
 * of TinyASR's own demo, whose authors tuned them on real speech.
 */
const CHECKS = [
  { speechSeconds: 1, probability: 0.85 },
  { speechSeconds: 2, probability: 0.75 },
  { speechSeconds: 5, probability: 0.6 },
  { speechSeconds: 10, probability: 0.6 },
  { speechSeconds: 20, probability: 0.6 },
] as const;
/** Once sure, only a clearly surer answer changes the language again. */
const CHANGE_PROBABILITY = 0.8;
/** At the end of a short recording, a likely answer is better than keeping the first guess. */
const FINAL_PROBABILITY = 0.4;
/** After this much speech, a language that is sure stays. */
const SETTLED_SECONDS = 5;

/** Decides on the one language of a recording from what the detector says. */
export class LanguageChoice {
  #check = 0;
  #sure = false;

  /** Starts with a guess: the language of the last recording. */
  constructor(public language: LanguageCode) {}

  /** No more listening is needed; the language is final. */
  get settled(): boolean {
    return this.#check >= CHECKS.length;
  }

  /** How many seconds of audio have to be there before the next check makes sense. */
  get nextCheckSeconds(): number {
    return CHECKS[this.#check]?.speechSeconds ?? Infinity;
  }

  consider({ language, probability, speechSeconds }: Detection): void {
    const check = CHECKS[this.#check];
    // The recording so far may be mostly pauses.
    if (!check || speechSeconds < check.speechSeconds * 0.9) return;
    while (this.nextCheckSeconds * 0.9 <= speechSeconds) this.#check += 1;
    if (probability >= check.probability && (!this.#sure || probability >= CHANGE_PROBABILITY)) {
      this.language = language;
      this.#sure = true;
    }
    if (this.#sure && speechSeconds >= SETTLED_SECONDS * 0.9) this.#check = CHECKS.length;
  }

  /** The recording is over: decide with what there is. */
  conclude(detection: Detection | null): void {
    if (!this.#sure && detection && detection.probability >= FINAL_PROBABILITY) this.language = detection.language;
    this.#check = CHECKS.length;
  }
}
