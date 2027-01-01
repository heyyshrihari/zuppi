import { type DesktopApi, HISTORY_SIZE, type HistoryEntry, type HistorySnapshot } from '@voice/core';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Sheet } from './Sheet';
import { Icon } from './icons';
import { formatAgo } from './messages';

interface HistorySheetProps {
  readonly api: DesktopApi;
  readonly history: HistorySnapshot;
  readonly open: boolean;
  readonly onClose: () => void;
}

/** The last copied texts. Number keys copy at once; arrows and Return work as in any list. */
export function HistorySheet({ api, history, open, onClose }: HistorySheetProps) {
  const { entries } = history;
  return (
    <Sheet
      title="Copied text"
      subtitle={history.status === 'on' ? `Your ${HISTORY_SIZE} most recent` : undefined}
      open={open}
      onClose={onClose}
      action={
        entries.length > 0 && (
          <button type="button" className="button quiet" onClick={() => void api.clearHistory()}>
            Clear
          </button>
        )
      }
    >
      <HistoryContent api={api} history={history} />
    </Sheet>
  );
}

function HistoryContent({ api, history }: Pick<HistorySheetProps, 'api' | 'history'>) {
  const { status, entries, currentId } = history;
  if (status === 'off') {
    return (
      <div className="empty">
        <p>Clipboard history is off. Nothing you copy is remembered.</p>
        <button type="button" className="button primary" onClick={() => void api.setHistoryEnabled(true)}>
          Turn on
        </button>
      </div>
    );
  }
  if (status === 'blocked') {
    return (
      <div className="empty">
        <p>
          macOS asks before an app may read copied text. To keep a history, set “Paste from Other Apps” to Allow for
          this app in System Settings → Privacy &amp; Security.
        </p>
        <button type="button" className="button primary" onClick={() => void api.requestClipboardAccess()}>
          Allow access…
        </button>
      </div>
    );
  }
  return (
    <>
      {entries.length > 0 ? (
        <EntryList entries={entries} currentId={currentId} onCopy={(id) => api.copyFromHistory(id)} />
      ) : (
        <div className="empty">
          <Icon name="history" size={28} />
          <p>Copy text in any app and it appears here.</p>
        </div>
      )}
      <p className="privacy">
        <Icon name="lock" />
        <span>
          Kept in memory on this Mac until you quit, never saved or uploaded. Passwords are skipped if your password
          manager marks them as private.
        </span>
      </p>
    </>
  );
}

interface EntryListProps {
  readonly entries: readonly HistoryEntry[];
  readonly currentId: number | null;
  readonly onCopy: (id: number) => Promise<unknown>;
}

function EntryList({ entries, currentId, onCopy }: EntryListProps) {
  const ref = useRef<HTMLOListElement>(null);
  const now = useNow();
  const focusEntry = (index: number) => ref.current?.querySelectorAll('button')[index]?.focus();

  const copy = async (id: number) => {
    await onCopy(id);
    // The entry has moved to the top; the focus goes with it.
    focusEntry(0);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const focused = [...(ref.current?.querySelectorAll('button') ?? [])].indexOf(event.target as HTMLButtonElement);
    const numbered = entries[Number(event.key) - 1];
    if (/^[1-9]$/.test(event.key) && numbered) void copy(numbered.id);
    else if (event.key === 'ArrowDown') focusEntry(Math.min(focused + 1, entries.length - 1));
    else if (event.key === 'ArrowUp') focusEntry(Math.max(focused - 1, 0));
    else return;
    event.preventDefault();
  };

  return (
    <ol className="group entries" ref={ref} onKeyDown={onKeyDown}>
      {entries.map((entry, index) => (
        <li key={entry.id}>
          <button
            type="button"
            // So that the number keys work as soon as the list opens.
            data-initial-focus={index === 0 ? '' : undefined}
            aria-current={entry.id === currentId}
            aria-keyshortcuts={String(index + 1)}
            title={entry.id === currentId ? 'On the clipboard' : `Copy (${index + 1})`}
            onClick={() => void copy(entry.id)}
          >
            <span className="preview">{entry.preview}</span>
            <span className="copy-mark" data-current={entry.id === currentId}>
              <Icon name={entry.id === currentId ? 'check' : 'copy'} />
            </span>
            <span className="detail">
              {entry.id === currentId ? (
                <strong className="done">On the clipboard</strong>
              ) : (
                formatAgo(entry.copiedAt, now)
              )}
              {describeSize(entry) && <span>· {describeSize(entry)}</span>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The time, refreshed often enough for "2 min ago". */
function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Only for texts whose preview does not show everything. */
function describeSize({ characters, lines }: HistoryEntry): string {
  const number = new Intl.NumberFormat('en');
  if (lines > 2) return `${number.format(lines)} lines`;
  return characters > 110 ? `${number.format(characters)} characters` : '';
}
