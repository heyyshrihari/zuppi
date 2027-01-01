import { VAD_FILE, bundledUrl, downloadSize } from '@voice/asr';
import {
  APP_NAME,
  BRANDING,
  type DictationSnapshot,
  type HistorySnapshot,
  type ShortcutStatus,
  THEMES,
  type Theme,
} from '@voice/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { LanguageSettings } from './LanguageSettings';
import { Sheet } from './Sheet';
import { ShortcutField } from './ShortcutField';
import { controller, desktop } from './dictation';
import { Icon } from './icons';
import { formatMegabytes } from './messages';
import { type Preferences, preferences } from './preferences';
import { theme } from './theme';

const THEME_LABELS: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' };

function ThemeField() {
  const selected = useSyncExternalStore(theme.subscribe, theme.get);
  return (
    <fieldset className="segments">
      <legend className="visually-hidden">Appearance</legend>
      {THEMES.map((value) => (
        <label key={value}>
          <input
            type="radio"
            name="theme"
            value={value}
            checked={value === selected}
            onChange={() => theme.set(value)}
          />
          <span>{THEME_LABELS[value]}</span>
        </label>
      ))}
    </fieldset>
  );
}

interface SettingsProps {
  readonly onShowHow: () => void;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly settings: Preferences;
  readonly snapshot: DictationSnapshot;
  readonly history: HistorySnapshot;
  readonly shortcut: ShortcutStatus | null;
  readonly onShortcutChange: (shortcut: ShortcutStatus) => void;
}

export function Settings({
  onShowHow,
  open,
  onClose,
  settings,
  snapshot,
  history,
  shortcut,
  onShortcutChange,
}: SettingsProps) {
  const [openAtLogin, setOpenAtLogin] = useState<boolean | null>(null);
  useEffect(() => {
    if (open) void desktop?.getOpenAtLogin().then(setOpenAtLogin);
  }, [open]);

  return (
    <Sheet title="Settings" open={open} onClose={onClose}>
      <h3>Appearance</h3>
      <ThemeField />

      <h3>Dictation</h3>
      <div className="group">
        {desktop && (
          <>
            <ShortcutField role="start" api={desktop} shortcut={shortcut} onChange={onShortcutChange} />
            <ShortcutField role="stop" api={desktop} shortcut={shortcut} onChange={onShortcutChange} />
          </>
        )}
        <label className="setting">
          <div>
            <strong>Copy automatically</strong>
            <p>{desktop ? 'As soon as you stop.' : 'As soon as you stop, if your browser allows it.'}</p>
          </div>
          <input
            type="checkbox"
            role="switch"
            checked={settings.autoCopy}
            onChange={(event) => preferences.set({ autoCopy: event.target.checked })}
          />
        </label>
        {desktop && openAtLogin !== null && (
          <label className="setting">
            <div>
              <strong>Open at login</strong>
              <p>So that the shortcut always works.</p>
            </div>
            <input
              type="checkbox"
              role="switch"
              checked={openAtLogin}
              onChange={(event) => void desktop?.setOpenAtLogin(event.target.checked).then(setOpenAtLogin)}
            />
          </label>
        )}
      </div>

      <h3>Languages</h3>
      <LanguageSettings settings={settings} snapshot={snapshot} />

      {desktop && history.status !== 'unsupported' && (
        <>
          <h3>Clipboard</h3>
          <div className="group">
            <label className="setting">
              <div>
                <strong>Remember copied text</strong>
                <p>Keeps the last five texts from any app in memory until you quit.</p>
              </div>
              <input
                type="checkbox"
                role="switch"
                checked={history.status !== 'off'}
                onChange={(event) => void desktop?.setHistoryEnabled(event.target.checked)}
              />
            </label>
          </div>
        </>
      )}

      {/* The desktop app brings its first language along, and turning off the others removes them. */}
      {!bundledUrl(VAD_FILE) && (
        <>
          <h3>Downloads</h3>
          <div className="group">
            <div className="setting">
              <div>
                <strong>Speech models</strong>
                <p>Use {formatMegabytes(downloadSize(settings.languages))}. You can download them again.</p>
              </div>
              <button
                type="button"
                className="button"
                disabled={!controller.canClearModel}
                onClick={() => {
                  void controller.clearModel();
                  onClose();
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </>
      )}

      <p className="privacy">
        <Icon name="lock" />
        <span>
          {APP_NAME} works on this device. Audio and transcripts are never uploaded or saved, and there is no tracking.
          The only downloads are the speech models, from huggingface.co.{' '}
          <button type="button" className="link" onClick={onShowHow}>
            How it works
          </button>
        </span>
      </p>
      <p className="signature">
        <strong>{APP_NAME}</strong> {BRANDING.tagline}
      </p>
    </Sheet>
  );
}
