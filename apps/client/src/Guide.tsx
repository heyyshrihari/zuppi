import { APP_NAME, type DesktopApi, HISTORY_SIZE, type ShortcutStatus } from '@voice/core';
import type { ReactNode } from 'react';
import { HowItWorks } from './HowItWorks';
import { Keys } from './Keys';
import { Sheet } from './Sheet';
import { ShortcutField } from './ShortcutField';
import { controlKey } from './shortcut';

type Platform = DesktopApi['platform'];

const SYSTEM_NAMES: Record<Platform, string> = { darwin: 'Mac', win32: 'Windows', linux: 'Linux' };

/** What differs between the systems and is hard to find out alone. */
const TIPS: Record<Platform, readonly string[]> = {
  darwin: [
    'The first time, macOS asks for the microphone. If you said no, turn it on in System Settings → Privacy & Security → Microphone.',
    'Closing the window keeps the app in the menu bar. The shortcut works as long as the app is running.',
  ],
  win32: [
    'If nothing is heard, open Windows Settings → Privacy & security → Microphone, and allow desktop apps to use it.',
    'Closing the window keeps the app next to the clock. If you do not see its icon, click the arrow there.',
  ],
  linux: [
    'Your desktop may ask once whether the app may use its shortcuts. Without permission they do not work.',
    'Closing the window keeps the app running. If your desktop shows no icon for it, open the app again to see the window.',
  ],
};

export type GuidePage = 'guide' | 'how';
const PAGES: readonly (readonly [GuidePage, string])[] = [
  ['guide', 'Use it'],
  ['how', 'How it works'],
];

interface GuideProps {
  /** Null while it is closed. */
  readonly page: GuidePage | null;
  readonly onPage: (page: GuidePage) => void;
  readonly onClose: () => void;
  readonly onShortcutChange: (shortcut: ShortcutStatus) => void;
  /** Null in browsers, which have no shortcut for other apps. */
  readonly desktop: { readonly api: DesktopApi; readonly shortcut: ShortcutStatus } | null;
  readonly hasHistory: boolean;
}

/** How to use the app and how it works, with the keys and the words of this system. */
export function Guide({ page, onPage, onClose, onShortcutChange, desktop, hasHistory }: GuideProps) {
  return (
    <Sheet title="Guide" open={page !== null} onClose={onClose}>
      <fieldset className="segments">
        <legend className="visually-hidden">Topic</legend>
        {PAGES.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="guide" checked={value === page} onChange={() => onPage(value)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {page === 'how' ? (
        <HowItWorks platform={desktop?.api.platform ?? null} />
      ) : (
        <Use desktop={desktop} hasHistory={hasHistory} onShortcutChange={onShortcutChange} />
      )}
    </Sheet>
  );
}

function Use({
  desktop,
  hasHistory,
  onShortcutChange,
}: Pick<GuideProps, 'desktop' | 'hasHistory' | 'onShortcutChange'>) {
  const control = controlKey(desktop?.api.platform ?? null);
  return (
    <>
      <ol className="group steps">
        {desktop ? (
          <>
            <li>
              <ShortcutField
                role="start"
                api={desktop.api}
                shortcut={desktop.shortcut}
                onChange={onShortcutChange}
                step={{ title: 'Speak', text: 'In any app. Press, then talk.' }}
              />
            </li>
            <li>
              <ShortcutField
                role="stop"
                api={desktop.api}
                shortcut={desktop.shortcut}
                onChange={onShortcutChange}
                step={{ title: 'Stop', text: desktop.shortcut.stop ? 'Copies your words.' : 'Press it again to copy.' }}
              />
            </li>
          </>
        ) : (
          <>
            <Step title="Speak">Click the microphone, then talk.</Step>
            <Step title="Stop">Click again. Your words are copied.</Step>
          </>
        )}
        <Step title="Paste" keys={[control, 'V']}>
          {desktop ? 'Anywhere. The system sets this key.' : 'Wherever you want the text.'}
        </Step>
      </ol>

      <h3>{APP_NAME} window</h3>
      <dl className="group shortcuts">
        <Row name="Discard a recording" keys={['Esc']} />
        {hasHistory && <Row name="Copied text" keys={[control, 'Y']} />}
        {hasHistory && (
          <Row
            name="Copy one of them again"
            keys={Array.from({ length: HISTORY_SIZE }, (_, index) => String(index + 1))}
          />
        )}
        <Row name="Settings" keys={[control, ',']} />
        <Row name="This guide" keys={[control, '/']} />
      </dl>

      {desktop && (
        <>
          <h3>On {SYSTEM_NAMES[desktop.api.platform]}</h3>
          <ul className="tips">
            {TIPS[desktop.api.platform].map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

interface StepProps {
  readonly title: string;
  readonly keys?: readonly string[];
  readonly children: ReactNode;
}

function Step({ title, keys, children }: StepProps) {
  return (
    <li>
      <div className="setting">
        <div>
          <strong>{title}</strong>
          <p>{children}</p>
        </div>
        {keys && <Keys keys={keys} />}
      </div>
    </li>
  );
}

function Row({ name, keys }: { readonly name: string; readonly keys: readonly string[] }) {
  return (
    <div className="setting">
      <dt>{name}</dt>
      <dd>
        <Keys keys={keys} />
      </dd>
    </div>
  );
}
