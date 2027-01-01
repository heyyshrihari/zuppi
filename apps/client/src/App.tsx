import { APP_NAME, type DictationSnapshot, type ShortcutStatus } from '@voice/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Content, showsBrand } from './Content';
import { Controls } from './Controls';
import { Guide, type GuidePage } from './Guide';
import { HistorySheet } from './HistorySheet';
import { Keys } from './Keys';
import { Settings } from './Settings';
import { type LineMode, VoiceLine } from './VoiceLine';
import { controller, desktop } from './dictation';
import { history as historyStore } from './history';
import { guideSeen } from './guide-seen';
import { Icon } from './icons';
import { preferences } from './preferences';
import { shortcutKeys, stopKeysOf } from './shortcut';

function lineMode({ state }: DictationSnapshot): LineMode {
  switch (state.phase) {
    case 'downloading-model':
      return 'progress';
    case 'recording':
      return 'live';
    case 'starting':
    case 'loading-model':
    case 'clearing-model':
    case 'finalizing':
      return 'busy';
    case 'copied':
      return 'done';
    default:
      return 'rest';
  }
}

const isGuide = (sheet: string | null): sheet is GuidePage => sheet === 'guide' || sheet === 'how';

export function App() {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const settings = useSyncExternalStore(preferences.subscribe, preferences.get);
  const history = useSyncExternalStore(historyStore.subscribe, historyStore.get);
  const [sheet, setSheet] = useState<'settings' | 'history' | GuidePage | null>(() =>
    desktop && !guideSeen.get() ? 'guide' : null,
  );
  const [shortcut, setShortcut] = useState<ShortcutStatus | null>(null);
  const { progress } = snapshot;
  const { phase } = snapshot.state;
  const keys = desktop && shortcut ? shortcutKeys(shortcut.accelerator, desktop.platform) : null;

  const hasHistory = desktop !== null && history.status !== 'unsupported';

  useEffect(() => {
    void desktop?.getShortcut().then(setShortcut);
    return desktop?.onShowGuide(() => setSheet('guide'));
  }, []);

  useEffect(() => {
    let recording = false;
    return controller.subscribe(() => {
      const before = recording;
      recording = controller.getSnapshot().state.phase === 'recording';
      // Someone who tries the shortcut out while reading the guide wants to see the words.
      if (recording && !before) setSheet((current) => (isGuide(current) ? null : current));
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === ',' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setSheet('settings');
      }
      if (event.key === '/' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setSheet('guide');
      }
      if (event.key.toLowerCase() === 'y' && event.metaKey && hasHistory) {
        event.preventDefault();
        setSheet('history');
      }
      // Escape closes an open sheet first.
      if (event.key === 'Escape' && !sheet) controller.cancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheet, hasHistory]);

  // A closing sheet reports that late, when another one may already be open.
  const closeSheet = (name: typeof sheet) => {
    if (isGuide(name)) guideSeen.set();
    setSheet((current) => (current === name || (isGuide(name) && isGuide(current)) ? null : current));
  };

  return (
    <div className="app" data-phase={phase}>
      <header className="bar">
        <span className="name" hidden={showsBrand(snapshot)}>
          {APP_NAME}
        </span>
        <div className="tools">
          {hasHistory && (
            <button
              type="button"
              className="icon-button"
              aria-label="Copied text"
              title="Copied text (⌘ Y)"
              onClick={() => setSheet('history')}
            >
              <Icon name="history" />
            </button>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label="Guide"
            title="Guide and shortcuts"
            onClick={() => setSheet('guide')}
          >
            <Icon name="help" />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Settings"
            title="Settings"
            onClick={() => setSheet('settings')}
          >
            <Icon name="settings" />
          </button>
        </div>
      </header>

      {shortcut?.problem && (
        <div className="banner" role="alert">
          <Icon name="warning" />
          <span>
            {keys && <Keys keys={keys} />} is used by {shortcut.problem === 'system' ? 'the system' : 'another app'}.
          </span>
          <button type="button" className="button" onClick={() => setSheet('settings')}>
            Change shortcut
          </button>
        </div>
      )}

      <main>
        <Content
          onShowHow={() => setSheet('how')}
          snapshot={snapshot}
          languages={settings.languages}
          shortcut={shortcut?.problem ? null : keys}
          stopShortcut={desktop && shortcut ? stopKeysOf(shortcut, desktop.platform) : null}
        />
      </main>
      <VoiceLine mode={lineMode(snapshot)} progress={progress ? progress.loadedBytes / progress.totalBytes : 0} />
      <Controls snapshot={snapshot} onAddLanguage={() => setSheet('settings')} />

      {hasHistory && desktop && (
        <HistorySheet
          api={desktop}
          history={history}
          open={sheet === 'history'}
          onClose={() => closeSheet('history')}
        />
      )}
      <Guide
        // Waits for the shortcut, so that the keys do not appear late.
        page={isGuide(sheet) && (!desktop || shortcut !== null) ? sheet : null}
        onPage={setSheet}
        onClose={() => closeSheet('guide')}
        onShortcutChange={setShortcut}
        desktop={desktop && shortcut ? { api: desktop, shortcut } : null}
        hasHistory={hasHistory}
      />
      <Settings
        onShowHow={() => setSheet('how')}
        open={sheet === 'settings'}
        onClose={() => closeSheet('settings')}
        settings={settings}
        snapshot={snapshot}
        history={history}
        shortcut={shortcut}
        onShortcutChange={setShortcut}
      />
    </div>
  );
}
