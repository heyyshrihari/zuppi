import { DEFAULT_LANGUAGE, type LanguageCode, type LanguageSelection, isLanguage } from '@voice/asr';

export interface Preferences {
  readonly autoCopy: boolean;
  readonly deviceId: string | null;
  /** The languages the user speaks. Never empty. */
  readonly languages: readonly LanguageCode[];
  /** One of them, or `auto` to find out by listening. */
  readonly language: LanguageCode | 'auto';
  /** What the last recording was in: the first guess for the next one. */
  readonly lastLanguage: LanguageCode;
}

const KEY = 'preferences';

/** Brings the language settings into a state that makes sense together. */
export function normalizeLanguages(
  languages: readonly LanguageCode[],
  language: unknown,
  lastLanguage: unknown,
): Pick<Preferences, 'languages' | 'language' | 'lastLanguage'> {
  const installed = languages.length > 0 ? [...new Set(languages)] : [DEFAULT_LANGUAGE];
  const isInstalled = (value: unknown): value is LanguageCode => isLanguage(value) && installed.includes(value);
  return {
    languages: installed,
    // With a single language there is nothing to detect.
    language: isInstalled(language) ? language : language === 'auto' && installed.length > 1 ? 'auto' : installed[0]!,
    lastLanguage: isInstalled(lastLanguage) ? lastLanguage : installed[0]!,
  };
}

function read(): Preferences {
  let stored: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof value === 'object' && value !== null) stored = value as Record<string, unknown>;
  } catch {
    // Blocked or damaged storage: use the defaults.
  }
  const { autoCopy, deviceId, languages, language, lastLanguage } = stored;
  return {
    autoCopy: typeof autoCopy === 'boolean' ? autoCopy : true,
    deviceId: typeof deviceId === 'string' ? deviceId : null,
    ...normalizeLanguages(Array.isArray(languages) ? languages.filter(isLanguage) : [], language, lastLanguage),
  };
}

let current = read();
const listeners = new Set<() => void>();

export const preferences = {
  get: (): Preferences => current,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  set: (change: Partial<Preferences>): void => {
    const next = { ...current, ...change };
    current = { ...next, ...normalizeLanguages(next.languages, next.language, next.lastLanguage) };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // Storage is blocked: the choice lasts until the page closes.
    }
    listeners.forEach((listener) => listener());
  },
};

export function languageSelection(): LanguageSelection {
  const { languages, language, lastLanguage } = current;
  return language === 'auto'
    ? { installed: languages, active: languages, first: lastLanguage }
    : { installed: languages, active: [language], first: language };
}
