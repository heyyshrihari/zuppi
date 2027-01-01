import { languageOf } from '@voice/asr';
import { useSyncExternalStore } from 'react';
import { controller } from './dictation';
import { Icon } from './icons';
import { changeLanguages } from './languages';
import { type Preferences, preferences } from './preferences';

const ADD = 'add';

/** Chooses one language or automatic detection. `onAdd` leads to the settings, where languages are added. */
export function LanguagePicker({ onAdd }: { readonly onAdd?: () => void }) {
  const { languages, language } = useSyncExternalStore(preferences.subscribe, preferences.get);
  useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const several = languages.length > 1;
  return (
    <label className="picker" title="Choose the language you speak">
      <span>{language === 'auto' ? 'Auto-detect' : languageOf(language).name}</span>
      <Icon name="chevrons" />
      <select
        aria-label="Language"
        value={language}
        disabled={!controller.canReloadModel}
        onChange={(event) => {
          if (event.target.value === ADD) onAdd?.();
          else void changeLanguages({ language: event.target.value as Preferences['language'] });
        }}
      >
        <option value="auto" disabled={!several}>
          {several ? 'Auto-detect' : 'Auto-detect (add a second language first)'}
        </option>
        {languages.map((code) => (
          <option key={code} value={code}>
            {languageOf(code).name}
          </option>
        ))}
        {onAdd && <option value={ADD}>Add languages…</option>}
      </select>
    </label>
  );
}
