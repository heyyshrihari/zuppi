import { LANGUAGES, type LanguageCode, downloadSize } from '@voice/asr';
import type { DictationSnapshot } from '@voice/core';
import { useState } from 'react';
import { LanguagePicker } from './LanguagePicker';
import { controller } from './dictation';
import { addLanguage, removeLanguage } from './languages';
import { formatMegabytes } from './messages';
import type { Preferences } from './preferences';

interface LanguageSettingsProps {
  readonly settings: Preferences;
  readonly snapshot: DictationSnapshot;
}

export function LanguageSettings({ settings, snapshot }: LanguageSettingsProps) {
  const { languages } = settings;
  const [adding, setAdding] = useState<LanguageCode | null>(null);
  const [failed, setFailed] = useState<LanguageCode | null>(null);
  const noModel = snapshot.state.phase === 'model-missing';

  const toggle = async (code: LanguageCode, on: boolean) => {
    setFailed(null);
    setAdding(on ? code : null);
    const done = await (on ? addLanguage(code) : removeLanguage(code));
    setAdding(null);
    if (!done) setFailed(code);
  };

  const describe = (code: LanguageCode): string => {
    if (failed === code) return 'Could not be downloaded. Check your internet connection.';
    if (adding === code) {
      const { progress } = snapshot;
      return progress
        ? `Downloading: ${formatMegabytes(progress.loadedBytes)} of ${formatMegabytes(progress.totalBytes)}`
        : 'Getting ready…';
    }
    if (languages.includes(code)) return noModel ? 'Not downloaded yet' : 'Ready';
    const extra = downloadSize([...languages, code]) - downloadSize(languages);
    return extra > 0 ? `Downloads ${formatMegabytes(extra)}` : 'No extra download';
  };

  return (
    <>
      <div className="group">
        <div className="setting">
          <div>
            <strong>I speak</strong>
            <p>One language per recording.</p>
          </div>
          <LanguagePicker />
        </div>
        {LANGUAGES.map(({ code, name, nativeName }) => {
          const on = languages.includes(code) && failed !== code;
          return (
            <label className="setting" key={code}>
              <div>
                <strong>
                  {name}
                  {name !== nativeName && <span lang={code}> {nativeName}</span>}
                </strong>
                <p role={adding === code || failed === code ? 'status' : undefined} data-problem={failed === code}>
                  {describe(code)}
                </p>
              </div>
              <input
                type="checkbox"
                role="switch"
                checked={on}
                disabled={!controller.canReloadModel || (on && languages.length === 1)}
                onChange={(event) => void toggle(code, event.target.checked)}
              />
            </label>
          );
        })}
      </div>
      <p className="note">
        Auto-detect listens for which of your languages you speak and keeps to that one. It needs a second or two of
        speech, so for very short phrases choose the language yourself. Turn on only languages you use: fewer choices
        make it more reliable. Sentences that mix languages are not supported.
      </p>
    </>
  );
}
