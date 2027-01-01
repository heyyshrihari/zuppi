import type { ReactNode } from 'react';

/** One set: 24-unit grid, 1.75 stroke, round ends. */
const PATHS = {
  microphone: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </>
  ),
  microphoneOff: (
    <>
      <path d="M15 9.5V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5.5 11.5a6.5 6.5 0 0 0 10.4 5.2M18.1 13.6a6.4 6.4 0 0 0 .4-2.1M12 18v3M4 4l16 16" />
    </>
  ),
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />,
  settings: (
    <>
      <path d="M4 7.5h9M18.5 7.5H20M4 16.5h1.5M11 16.5h9" />
      <circle cx="15.75" cy="7.5" r="2.75" />
      <circle cx="8.25" cy="16.5" r="2.75" />
    </>
  ),
  history: (
    <>
      <path d="M8.5 5H7a2 2 0 0 0-2 2v11.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1.5" />
      <rect x="8.5" y="3" width="7" height="4" rx="1.25" />
      <path d="M8.75 11.5h6.5M8.75 15.5h4" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.7a2.45 2.45 0 1 1 3.6 2.15c-.8.45-1.2.9-1.2 1.75M12 16.4v.1" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5" />
      <path d="M15.5 5.5A2 2 0 0 0 13.5 4H6.5A2.5 2.5 0 0 0 4 6.5v7a2 2 0 0 0 1.5 2" />
    </>
  ),
  close: <path d="m7 7 10 10M17 7 7 17" />,
  voice: <path d="M4.5 10.5v3M8.25 8v8M12 4.5v15M15.75 8v8M19.5 10.5v3" />,
  cloudOff: (
    <>
      <path d="M9.2 6.6a5.3 5.3 0 0 1 7.9 4.1 3.9 3.9 0 0 1 2.7 6.1M16.5 18.5H7.6a4.1 4.1 0 0 1-.9-8.1c.1-.8.4-1.5 .8-2.1" />
      <path d="M4 4l16 16" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  warning: (
    <>
      <path d="M12 4 3 19.5h18zM12 10v4" />
      <path d="M12 16.8v.1" />
    </>
  ),
  lock: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  chevrons: <path d="m8.5 9.5 3.5-3.5 3.5 3.5M8.5 14.5l3.5 3.5 3.5-3.5" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

/** Decorative: the element around it carries the name. */
export function Icon({ name, size = 16 }: { readonly name: IconName; readonly size?: 16 | 28 }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}
