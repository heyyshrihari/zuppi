import { APP_NAME, type DesktopApi } from '@voice/core';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

type Platform = DesktopApi['platform'] | null;

const placeOf = (platform: Platform): string =>
  platform === 'darwin'
    ? 'this Mac'
    : platform === 'win32'
      ? 'this PC'
      : platform === 'linux'
        ? 'this computer'
        : 'this device';

/** The clipboard belongs to the system, and some systems can share it. Honest, so that the rest is believed. */
const CLIPBOARD_NOTES: Record<NonNullable<Platform>, string> = {
  darwin: 'Other apps can read the clipboard, and macOS can share it with your other Apple devices.',
  win32: 'Other apps can read the clipboard, and Windows can sync it if you turned that on.',
  linux: 'Other apps can read the clipboard, and some desktops keep a history of it.',
};

/** Where the voice goes, and where it does not. */
export function HowItWorks({ platform }: { readonly platform: Platform }) {
  const place = placeOf(platform);
  return (
    <div className="how">
      <p className="claim">Your voice never leaves {place}.</p>
      <ol className="group path" aria-label={`On ${place}`}>
        <Stop icon="microphone" title="Your voice">
          Heard only while you dictate. Never saved.
        </Stop>
        <Stop icon="voice" title="Speech recognition">
          {APP_NAME} turns the sound into words right here.
        </Stop>
        <Stop icon="history" title="Your text">
          Goes to your clipboard, ready to paste.
        </Stop>
      </ol>
      <div className="outside">
        <Icon name="cloudOff" />
        <div>
          <strong>Nothing you say is uploaded</strong>
          <p>{APP_NAME} sends neither your voice nor your text. No account, no tracking.</p>
        </div>
      </div>

      <h3>See for yourself</h3>
      <p className="plain">
        Turn off your internet connection and dictate. It still works, because nothing has to be sent.
      </p>

      <h3>Good to know</h3>
      <ul className="tips">
        <li>
          {platform
            ? 'English is built in. Other languages are downloaded once, from huggingface.co. That is all the app uses the internet for.'
            : 'The speech models are downloaded once, from huggingface.co. That is all the internet is used for.'}
        </li>
        <li>{platform ? CLIPBOARD_NOTES[platform] : 'Other apps can read the clipboard of your device.'}</li>
      </ul>
    </div>
  );
}

function Stop({
  icon,
  title,
  children,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <li>
      <span className="path-icon">
        <Icon name={icon} />
      </span>
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </li>
  );
}
