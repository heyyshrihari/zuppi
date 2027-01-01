import type { AsrEvent, ErrorCode, Word } from '@voice/core';
import type { Detection } from './language-choice';
import { type LanguageCode, isLanguage } from './registry';

export type AsrRequest =
  | { readonly type: 'QUERY_MODEL'; readonly installed: readonly LanguageCode[] }
  | {
      readonly type: 'LOAD_MODEL';
      /** Downloaded and kept. */
      readonly installed: readonly LanguageCode[];
      /** Ready for use: one language, or several to choose from by listening. */
      readonly active: readonly LanguageCode[];
    }
  | { readonly type: 'CLEAR_MODEL' }
  | {
      readonly type: 'START_SESSION';
      readonly sessionId: number;
      /** The language, or the first guess if several are active. */
      readonly language: LanguageCode;
      readonly sampleRate: number;
    }
  | { readonly type: 'AUDIO_CHUNK'; readonly sessionId: number; readonly samples: Float32Array<ArrayBuffer> }
  | { readonly type: 'FINISH_SESSION'; readonly sessionId: number }
  | { readonly type: 'CANCEL_SESSION'; readonly sessionId: number };

export type AsrResponse =
  | { readonly type: 'MODEL_STATUS'; readonly cached: boolean }
  | { readonly type: 'MODEL_PROGRESS'; readonly loadedBytes: number; readonly totalBytes: number }
  | { readonly type: 'MODEL_LOADING' }
  | { readonly type: 'MODEL_READY'; readonly languages: readonly string[]; readonly engineVersion: number }
  | { readonly type: 'MODEL_CLEARED' }
  | { readonly type: 'EVENTS'; readonly sessionId: number; readonly events: readonly AsrEvent[] }
  | { readonly type: 'SESSION_FINISHED'; readonly sessionId: number }
  | {
      readonly type: 'ERROR';
      readonly code: ErrorCode;
      readonly message: string;
      /** Set when only this session failed. */
      readonly sessionId?: number;
    };

const MAX_CHUNK_SAMPLES = 1 << 20;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isSessionId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const isLanguageList = (value: unknown): value is LanguageCode[] =>
  Array.isArray(value) && value.length > 0 && value.every(isLanguage) && new Set(value).size === value.length;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Checks a message at the worker boundary; null if it is malformed. */
export function parseRequest(message: unknown): AsrRequest | null {
  if (!isRecord(message)) return null;
  const { type, installed, active, language, sessionId, sampleRate, samples } = message;
  switch (type) {
    case 'QUERY_MODEL':
      return isLanguageList(installed) ? { type, installed } : null;
    case 'LOAD_MODEL':
      return isLanguageList(installed) && isLanguageList(active) && active.every((code) => installed.includes(code))
        ? { type, installed, active }
        : null;
    case 'CLEAR_MODEL':
      return { type };
    case 'START_SESSION':
      return isSessionId(sessionId) && isLanguage(language) && isNumber(sampleRate)
        ? { type, sessionId, language, sampleRate }
        : null;
    case 'AUDIO_CHUNK':
      return isSessionId(sessionId) && samples instanceof Float32Array && samples.length <= MAX_CHUNK_SAMPLES
        ? { type, sessionId, samples: samples as Float32Array<ArrayBuffer> }
        : null;
    case 'FINISH_SESSION':
    case 'CANCEL_SESSION':
      return isSessionId(sessionId) ? { type, sessionId } : null;
    default:
      return null;
  }
}

function parseWords(value: unknown): Word[] {
  if (!Array.isArray(value)) throw new TypeError('bad word list');
  return value.map((word: unknown) => {
    if (!isRecord(word) || typeof word.text !== 'string' || !isNumber(word.start) || !isNumber(word.end)) {
      throw new TypeError('bad word');
    }
    return { text: word.text, start: word.start, end: word.end, join: word.join === true };
  });
}

/** Turns what the WebAssembly adapter returns into typed events; throws if the adapter and this file disagree. */
export function parseEvents(value: unknown): AsrEvent[] {
  if (!Array.isArray(value)) throw new TypeError('bad event list');
  return value.map((event: unknown): AsrEvent => {
    if (!isRecord(event)) throw new TypeError('bad event');
    switch (event.type) {
      case 'commit':
      case 'replace':
        return { type: event.type, words: parseWords(event.words) };
      case 'partial':
        return { type: 'partial', open: parseWords(event.open), tail: parseWords(event.tail) };
      case 'eou':
        return { type: 'eou', at: Number(event.at), probability: Number(event.probability) };
      default:
        throw new TypeError('unknown event');
    }
  });
}

/** The detector's answer; null if it heard no speech. */
export function parseDetection(value: unknown): Detection | null {
  if (value === null) return null;
  if (!isRecord(value)) throw new TypeError('bad detection');
  const { language, probability, speechSeconds } = value;
  if (!isLanguage(language) || !isNumber(probability) || !isNumber(speechSeconds)) throw new TypeError('bad detection');
  return { language, probability, speechSeconds };
}
