import { expect, it } from 'vitest';
import { languageSelection, normalizeLanguages, preferences } from '../src/preferences';

it('keeps the language settings consistent', () => {
  expect(normalizeLanguages([], 'hi', 'xx')).toEqual({ languages: ['en'], language: 'en', lastLanguage: 'en' });
  // Nothing to detect with one language.
  expect(normalizeLanguages(['hi'], 'auto', 'en')).toEqual({ languages: ['hi'], language: 'hi', lastLanguage: 'hi' });
  expect(normalizeLanguages(['en', 'te', 'te'], 'auto', 'te')).toEqual({
    languages: ['en', 'te'],
    language: 'auto',
    lastLanguage: 'te',
  });
});

it('selects one language, or all of them for detection', () => {
  preferences.set({ languages: ['en', 'hi'], language: 'hi' });
  expect(languageSelection()).toEqual({ installed: ['en', 'hi'], active: ['hi'], first: 'hi' });
  preferences.set({ language: 'auto', lastLanguage: 'hi' });
  expect(languageSelection()).toEqual({ installed: ['en', 'hi'], active: ['en', 'hi'], first: 'hi' });
  // Removing the chosen language falls back to what is left.
  preferences.set({ languages: ['en'] });
  expect(preferences.get()).toMatchObject({ language: 'en', lastLanguage: 'en' });
});
