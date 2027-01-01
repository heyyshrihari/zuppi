import { APP_NAME, BRANDING } from '@voice/core';

/** The name and the tagline, next to the five bars of the app icon. */
export function Brand() {
  return (
    <div className="brand">
      <h1>
        <svg className="mark" viewBox="0 0 30 24" aria-hidden="true">
          <path d="M3 10.5v3M9 7v10M15 2v20M21 7v10M27 10.5v3" />
        </svg>
        {APP_NAME}
      </h1>
      <p className="tagline">{BRANDING.tagline}</p>
    </div>
  );
}
