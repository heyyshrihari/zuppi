import { type LanguageCode, isLanguage } from '@voice/asr';
import { controller } from './dictation';
import { type Preferences, preferences } from './preferences';

/** Applies other languages, downloading them if needed. If that fails, everything stays as it was. */
export async function changeLanguages(change: Pick<Partial<Preferences>, 'languages' | 'language'>): Promise<boolean> {
  if (!controller.canReloadModel) return false;
  const { languages, language } = preferences.get();
  preferences.set(change);
  if (await controller.reloadModel()) return true;
  preferences.set({ languages, language });
  // The earlier languages are still downloaded.
  await controller.reloadModel();
  return false;
}

export const addLanguage = (code: LanguageCode): Promise<boolean> =>
  changeLanguages({ languages: [...preferences.get().languages, code] });

export const removeLanguage = (code: LanguageCode): Promise<boolean> =>
  changeLanguages({ languages: preferences.get().languages.filter((other) => other !== code) });

/** Starts the next recording with the language of this one. */
export function rememberLanguage(): void {
  controller.subscribe(() => {
    const { transcript, finalText } = controller.getSnapshot();
    const { language } = transcript;
    if (finalText && isLanguage(language) && language !== preferences.get().lastLanguage) {
      preferences.set({ lastLanguage: language });
    }
  });
}
