import { type LanguageCode, downloadSize, isLanguage, languageOf } from '@voice/asr';
import { APP_NAME, type DictationSnapshot, wordsToText } from '@voice/core';
import { type ReactNode, useEffect, useRef } from 'react';
import { Brand } from './Brand';
import { Keys } from './Keys';
import { desktop } from './dictation';
import { Icon } from './icons';
import { explainError, formatMegabytes } from './messages';

/** Above this length the words get smaller, so that more of them stay visible. */
const LONG_TEXT = 220;

interface ContentProps {
  readonly onShowHow: () => void;
  readonly snapshot: DictationSnapshot;
  readonly languages: readonly LanguageCode[];
  /** Null while there is none, or while it does not work. */
  readonly shortcut: readonly string[] | null;
  readonly stopShortcut: readonly string[] | null;
}

/** Nothing has been said yet, so the app introduces itself. The title bar then leaves out the name. */
export function showsBrand({ state, notice, transcript }: DictationSnapshot): boolean {
  if (state.phase === 'model-missing' || state.phase === 'downloading-model') return true;
  const waiting = state.phase === 'ready' || state.phase === 'starting' || state.phase === 'loading-model';
  return waiting && !notice && wordsToText(transcript.committed) === '' && wordsToText(transcript.partial) === '';
}

/** Everything above the line: what is happening, and the words. */
export function Content({ snapshot, languages, shortcut, stopShortcut, onShowHow }: ContentProps) {
  const { phase } = snapshot.state;
  if (phase === 'model-missing' || phase === 'downloading-model') {
    return <Setup snapshot={snapshot} languages={languages} onShowHow={onShowHow} />;
  }
  if (snapshot.state.phase === 'error') {
    const { code } = snapshot.state.error;
    const { title, detail } = explainError(code, desktop?.platform ?? null);
    return (
      <section className="message" role="alert">
        <span className="problem-icon">
          <Icon name={code.startsWith('microphone') ? 'microphoneOff' : 'warning'} size={28} />
        </span>
        <h1>{title}</h1>
        <p>{detail}</p>
      </section>
    );
  }

  const committed = wordsToText(snapshot.transcript.committed);
  const partial = wordsToText(snapshot.transcript.partial);
  const hasWords = committed !== '' || partial !== '';
  const brand = showsBrand(snapshot);
  return (
    <section className={hasWords ? 'session' : 'message'}>
      {brand && <Brand />}
      <p className="status" role="status">
        <Status snapshot={snapshot} shortcut={shortcut} stopShortcut={stopShortcut} />
      </p>
      {hasWords && <Transcript committed={committed} partial={partial} language={snapshot.transcript.language} />}
      {!hasWords && phase === 'recording' && <p className="prompt">Speak now</p>}
      {brand && (
        <p className="privacy-note">
          <Icon name="lock" />
          <span>
            Your voice never leaves this device.{' '}
            <button type="button" className="link" onClick={onShowHow}>
              How it works
            </button>
          </span>
        </p>
      )}
    </section>
  );
}

function Setup({ snapshot, languages, onShowHow }: Pick<ContentProps, 'snapshot' | 'languages' | 'onShowHow'>) {
  const { progress } = snapshot;
  return (
    <section className="message">
      <Brand />
      <p>
        {APP_NAME} turns speech into text on this device and puts it on your clipboard. Your voice is never uploaded.{' '}
        <button type="button" className="link" onClick={onShowHow}>
          How it works
        </button>
      </p>
      {snapshot.state.phase === 'downloading-model' ? (
        <p className="download">
          <progress
            className="visually-hidden"
            aria-label="Download"
            max={progress?.totalBytes ?? 1}
            value={progress?.loadedBytes ?? 0}
          />
          Downloading: {formatMegabytes(progress?.loadedBytes ?? 0)} of {formatMegabytes(progress?.totalBytes ?? 0)}
        </p>
      ) : (
        <p>
          To start, it needs one download ({formatMegabytes(downloadSize(languages))}) for{' '}
          {new Intl.ListFormat('en').format(languages.map((code) => languageOf(code).name))}. More languages are in the
          settings.
        </p>
      )}
    </section>
  );
}

function Status({ snapshot, shortcut, stopShortcut }: Omit<ContentProps, 'languages' | 'onShowHow'>): ReactNode {
  const { state, notice, finalText, transcript } = snapshot;
  // Shown only if it was detected; otherwise the user chose it and knows.
  const detected = isLanguage(transcript.language) && <span>{languageOf(transcript.language).name}</span>;
  switch (state.phase) {
    case 'starting':
    case 'loading-model':
      return 'Getting ready…';
    case 'clearing-model':
      return 'Removing the speech model…';
    case 'ready':
      if (notice === 'no-speech') return 'No speech heard. Your clipboard is unchanged.';
      if (notice === 'microphone-lost') return 'The microphone was disconnected.';
      if (finalText) return 'Ready to copy.';
      return shortcut ? (
        <>
          Press <Keys keys={shortcut} /> in any app and speak. Press{' '}
          {stopShortcut && stopShortcut.join() !== shortcut.join() ? <Keys keys={stopShortcut} /> : 'again'} to copy.
        </>
      ) : (
        'Click the microphone and speak. Click again to copy.'
      );
    case 'requesting-microphone':
      return 'Waiting for the microphone…';
    case 'recording':
      return (
        <>
          <strong className="live">
            <i className="live-dot" />
            Listening
          </strong>
          {detected}
          {shortcut && (
            <>
              <Keys keys={stopShortcut ?? shortcut} /> to stop
            </>
          )}
        </>
      );
    case 'finalizing':
      return 'Finalizing…';
    case 'copied':
      return (
        <>
          <strong className="done">
            <Icon name="check" />
            {notice === 'microphone-lost'
              ? 'The microphone was disconnected. What you said is copied.'
              : 'Copied. Paste anywhere.'}
          </strong>
          {detected}
          {desktop && <Keys keys={desktop.platform === 'darwin' ? ['⌘', 'V'] : ['Ctrl', 'V']} />}
        </>
      );
    case 'clipboard-fallback':
      return (
        <strong className="warn">
          <Icon name="warning" />
          Automatic copying was blocked. Use the Copy button.
        </strong>
      );
    default:
      return null;
  }
}

interface TranscriptProps {
  readonly committed: string;
  readonly partial: string;
  readonly language: string | null;
}

function Transcript({ committed, partial, language }: TranscriptProps) {
  const ref = useRef<HTMLDivElement>(null);

  // Follow the newest words, also when the window gets smaller.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const follow = () => element.scrollTo({ top: element.scrollHeight });
    follow();
    const resize = new ResizeObserver(follow);
    resize.observe(element);
    return () => resize.disconnect();
  }, [committed, partial]);

  return (
    <div
      className="transcript"
      data-long={committed.length + partial.length > LONG_TEXT}
      ref={ref}
      role="region"
      aria-label="Transcript"
      lang={language ?? undefined}
      tabIndex={0}
    >
      {committed} {partial && <span className="partial">{partial}</span>}
    </div>
  );
}
