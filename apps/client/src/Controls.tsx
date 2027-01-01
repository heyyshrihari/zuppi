import type { DictationSnapshot } from '@voice/core';
import { useEffect, useState } from 'react';
import { LanguagePicker } from './LanguagePicker';
import { MicrophonePicker } from './MicrophonePicker';
import { controller, desktop } from './dictation';
import { Icon } from './icons';
import { formatElapsed } from './messages';

interface ControlsProps {
  readonly snapshot: DictationSnapshot;
  readonly onAddLanguage: () => void;
}

/** Everything below the line. The main button is always in the same place. */
export function Controls({ snapshot, onAddLanguage }: ControlsProps) {
  const { state, recordingSince, finalText } = snapshot;
  const { phase } = state;

  if (phase === 'model-missing' || phase === 'downloading-model') {
    return (
      <div className="controls">
        <button type="button" className="button primary large" disabled={phase !== 'model-missing'} onClick={setUp}>
          {phase === 'model-missing' ? 'Download speech model' : 'Downloading…'}
        </button>
      </div>
    );
  }
  if (state.phase === 'error') {
    return (
      <div className="controls">
        <button
          type="button"
          className="button primary large"
          onClick={() => void (state.modelReady ? controller.start() : controller.loadModel())}
        >
          Try again
        </button>
        {desktop && state.error.code === 'microphone-denied' && (
          <button type="button" className="button large" onClick={() => void desktop?.openMicrophoneSettings()}>
            Open settings
          </button>
        )}
      </div>
    );
  }

  const recording = phase === 'recording';
  const active = recording || phase === 'requesting-microphone';
  const busy = ['starting', 'loading-model', 'clearing-model', 'finalizing'].includes(phase);
  return (
    <div className="controls three">
      <div className="slot">
        {recording && recordingSince !== null && <Elapsed since={recordingSince} />}
        {!active && !busy && (
          <div className="pickers">
            <LanguagePicker onAdd={onAddLanguage} />
            <MicrophonePicker phase={phase} />
          </div>
        )}
      </div>
      <button
        type="button"
        className="record"
        data-recording={recording}
        disabled={busy}
        aria-label={recording ? 'Stop' : 'Start speaking'}
        title={recording ? 'Stop and copy' : 'Start speaking'}
        onClick={() => void controller.toggle()}
      >
        <Icon name={recording ? 'stop' : 'microphone'} size={28} />
      </button>
      <div className="slot end">
        {active && (
          <button type="button" className="button quiet" title="Discard (Esc)" onClick={() => controller.cancel()}>
            Discard
          </button>
        )}
        {finalText && !active && (
          <button
            type="button"
            className={phase === 'clipboard-fallback' ? 'button primary' : 'button'}
            aria-label="Copy transcript"
            onClick={() => void controller.copy()}
          >
            <Icon name="copy" />
            Copy
          </button>
        )}
      </div>
    </div>
  );
}

function setUp(): void {
  // Ask now, while the user is looking at the app, rather than at the first shortcut press in another one.
  void desktop?.requestMicrophone();
  void navigator.storage?.persist?.().catch(() => false);
  void controller.loadModel();
}

function Elapsed({ since }: { readonly since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return <time className="elapsed">{formatElapsed(now - since)}</time>;
}
