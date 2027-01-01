import { listMicrophones } from '@voice/audio';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from './icons';
import { preferences } from './preferences';

function useMicrophones(phase: string) {
  const [microphones, setMicrophones] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    let current = true;
    const refresh = () =>
      void listMicrophones().then(
        (list) => current && setMicrophones(list),
        () => {},
      );
    refresh();
    navigator.mediaDevices?.addEventListener('devicechange', refresh);
    return () => {
      current = false;
      navigator.mediaDevices?.removeEventListener('devicechange', refresh);
    };
    // Names become available once recording was allowed.
  }, [phase]);
  return microphones;
}

/** The system's own menu behind a compact label. Hidden while the browser does not reveal any device names. */
export function MicrophonePicker({ phase }: { readonly phase: string }) {
  const { deviceId } = useSyncExternalStore(preferences.subscribe, preferences.get);
  const microphones = useMicrophones(phase);
  if (microphones.length === 0) return null;
  const selected = microphones.find(({ id }) => id === deviceId);
  return (
    <label className="picker" title="Choose the microphone">
      <span>{selected?.label ?? 'Default mic'}</span>
      <Icon name="chevrons" />
      <select
        aria-label="Microphone"
        value={selected?.id ?? ''}
        onChange={(event) => preferences.set({ deviceId: event.target.value || null })}
      >
        <option value="">Default microphone</option>
        {microphones.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
