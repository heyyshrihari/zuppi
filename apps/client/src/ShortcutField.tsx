import { type DesktopApi, type ShortcutStatus, popularUsers } from '@voice/core';
import { type KeyboardEvent, useEffect, useId, useState } from 'react';
import { Keys } from './Keys';
import { acceleratorFrom, formatAccelerator, heldKeys, mayTypeCharacters, shortcutKeys, stopKeysOf } from './shortcut';

interface ShortcutFieldProps {
  /** `stop` is optional: without it, the first shortcut starts and stops. */
  readonly role: 'start' | 'stop';
  readonly api: DesktopApi;
  readonly shortcut: ShortcutStatus | null;
  readonly onChange: (shortcut: ShortcutStatus) => void;
  /** As a step of the guide: with its own words, the keys that work now, and a button that says what it does. */
  readonly step?: { readonly title: string; readonly text: string };
}

const HINTS = {
  start: {
    same: 'Starts and stops dictation in any app.',
    separate: 'Starts dictation in any app. Also stops it.',
  },
  stop: {
    same: 'Press the same shortcut again, or choose another.',
    separate: 'Stops and copies. So does the first.',
  },
};

/** Shows a shortcut and lets the user press a new one in its place. */
export function ShortcutField({ role, api, shortcut, onChange, step }: ShortcutFieldProps) {
  const [capturing, setCapturing] = useState(false);
  const [refusal, setRefusal] = useState('');
  const [held, setHeld] = useState<readonly string[]>([]);
  /** A key was pressed that cannot be a shortcut like this. */
  const [incomplete, setIncomplete] = useState(false);
  const [suggestions, setSuggestions] = useState<readonly string[]>([]);
  const format = (accelerator: string) => formatAccelerator(accelerator, api.platform);

  // The global shortcut would otherwise swallow the keys. Also restores it when the dialog closes mid-capture.
  useEffect(() => {
    if (!capturing) return;
    void api.suspendShortcut(true);
    void api.suggestShortcuts().then(setSuggestions);
    return () => void api.suspendShortcut(false);
  }, [api, capturing]);

  const binding = role === 'start' ? shortcut : (shortcut?.stop ?? null);
  const labelId = useId();

  const choose = async (accelerator: string | null) => {
    const { refused, ...status } =
      role === 'stop' || accelerator === null
        ? await api.setStopShortcut(accelerator)
        : await api.setShortcut(accelerator);
    setCapturing(false);
    onChange(status);
    if (!refused || accelerator === null) setRefusal('');
    else {
      const owner = refused === 'taken' ? 'another app' : api.platform === 'darwin' ? 'macOS' : 'the system';
      setRefusal(`${format(accelerator)} is used by ${owner}. Try a different one.`);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!capturing || event.key === 'Tab') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') return setCapturing(false);
    setHeld(heldKeys(event.nativeEvent, api.platform));
    // The key that started this may still be down.
    if (event.repeat) return;
    const accelerator = acceleratorFrom(event.nativeEvent, api.platform);
    if (accelerator) void choose(accelerator);
    else setIncomplete(!['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(event.key));
  };

  const others = binding ? popularUsers(binding.accelerator, api.platform) : [];
  const mac = api.platform === 'darwin';
  /** Back to one shortcut for both. Settings has a Remove button for it. */
  const canShare = step !== undefined && role === 'stop' && binding !== null;
  const warning =
    refusal ||
    (capturing && incomplete && `That does not work alone. Hold ${mac ? '⌃, ⌥ or ⌘' : 'Ctrl or Alt'} as well.`) ||
    (role === 'stop' &&
      binding?.problem &&
      `Used by ${binding.problem === 'system' ? 'the system' : 'another app'}. The start shortcut still stops.`) ||
    (others.length > 0 &&
      `Also the usual shortcut of ${new Intl.ListFormat('en', { type: 'disjunction' }).format(others)}. If you use it, both will react.`) ||
    (binding &&
      mayTypeCharacters(binding.accelerator, api.platform) &&
      'Some keyboards type special characters with Ctrl+Alt. If it does nothing, choose another.');
  const instruction = `Hold one or more of ${mac ? '⌃ ⌥ ⇧ ⌘' : 'Ctrl, Alt, Shift'}, then press a key.`;
  return (
    <div className="setting shortcut" data-step={step ? '' : undefined}>
      <div>
        <strong id={labelId}>{step?.title ?? (role === 'start' ? 'Shortcut' : 'Stop shortcut')}</strong>
        <p role="status" data-problem={Boolean(warning)}>
          {warning || (capturing && instruction) || step?.text || HINTS[role][shortcut?.stop ? 'separate' : 'same']}
        </p>
      </div>
      {step && shortcut && !capturing && (
        <Keys
          keys={
            role === 'start' ? shortcutKeys(shortcut.accelerator, api.platform) : stopKeysOf(shortcut, api.platform)
          }
        />
      )}
      {!step && role === 'stop' && binding && !capturing && (
        <button type="button" className="button quiet" onClick={() => void choose(null)}>
          Remove
        </button>
      )}
      <button
        type="button"
        className={step && !capturing ? 'button' : 'button key'}
        aria-label={step && !capturing ? `Change the shortcut for ${step.title}` : undefined}
        aria-describedby={labelId}
        data-capturing={capturing}
        onClick={() => {
          setRefusal('');
          setHeld([]);
          setIncomplete(false);
          setCapturing(true);
        }}
        onBlur={() => setCapturing(false)}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => capturing && setHeld(heldKeys(event.nativeEvent, api.platform))}
      >
        {capturing && held.length > 0 ? (
          <Keys keys={[...held, '…']} />
        ) : capturing || !shortcut ? (
          'Press keys…'
        ) : step ? (
          'Change'
        ) : binding ? (
          <Keys keys={shortcutKeys(binding.accelerator, api.platform)} />
        ) : (
          'Same'
        )}
      </button>
      {(capturing || refusal) && (suggestions.length > 0 || canShare) && (
        <p className="suggestions">
          {suggestions.length > 0 && 'Suggested:'}
          {suggestions.map((accelerator) => (
            <button
              key={accelerator}
              type="button"
              className="button key"
              aria-label={`Use ${format(accelerator)}`}
              // Keeps the focus, whose loss would end the capture before the click arrives.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void choose(accelerator)}
            >
              <Keys keys={shortcutKeys(accelerator, api.platform)} />
            </button>
          ))}
          {canShare && (
            <button
              type="button"
              className="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void choose(null)}
            >
              Same as start
            </button>
          )}
        </p>
      )}
    </div>
  );
}
