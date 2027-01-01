import { describe, expect, it } from 'vitest';
import { hasWindowMaterial, isValidAccelerator } from '../src/desktop';
import { AppError } from '../src/errors';
import { type MachineState, transition } from '../src/machine';

const next = (
  phase: Exclude<MachineState['phase'], 'error'>,
  type: 'START' | 'STOP' | 'CANCEL' | 'COPIED' | 'DOWNLOAD',
) => transition({ phase }, { type })?.phase ?? null;

describe('state machine', () => {
  it.each([
    ['ready', 'START', 'requesting-microphone'],
    ['copied', 'START', 'requesting-microphone'],
    ['clipboard-fallback', 'START', 'requesting-microphone'],
    ['recording', 'STOP', 'finalizing'],
    ['recording', 'CANCEL', 'ready'],
    ['finalizing', 'COPIED', 'copied'],
    ['loading-model', 'DOWNLOAD', 'downloading-model'],
  ] as const)('%s + %s → %s', (from, event, to) => expect(next(from, event)).toBe(to));

  it.each([
    ['recording', 'START'],
    ['finalizing', 'START'],
    ['finalizing', 'STOP'],
    ['ready', 'STOP'],
    ['ready', 'CANCEL'],
    ['recording', 'COPIED'],
    ['model-missing', 'START'],
    ['downloading-model', 'START'],
    ['recording', 'DOWNLOAD'],
  ] as const)('rejects %s + %s', (from, event) => expect(next(from, event)).toBeNull());

  it('leaves an error only the way its cause allows', () => {
    const error = new AppError('engine-crashed');
    expect(transition({ phase: 'error', error, modelReady: true }, { type: 'START' })?.phase).toBe(
      'requesting-microphone',
    );
    expect(transition({ phase: 'error', error, modelReady: false }, { type: 'START' })).toBeNull();
    expect(transition({ phase: 'error', error, modelReady: false }, { type: 'LOAD' })?.phase).toBe('loading-model');
  });
});

describe('accelerators', () => {
  it.each(['CommandOrControl+Shift+Space', 'Alt+D', 'F8', 'Shift+F5', 'Control+Alt+/'])('accepts %s', (value) =>
    expect(isValidAccelerator(value)).toBe(true),
  );
  it.each(['', 'Space', 'Shift+A', 'Command', 'Command+', 'Command+Command+A', 'Foo+A', 'Alt+Enter', 42, null])(
    'rejects %s',
    (value) => expect(isValidAccelerator(value)).toBe(false),
  );
});

it('knows where the system draws a material behind the window', () => {
  expect(hasWindowMaterial('darwin', '13.0')).toBe(true);
  expect(hasWindowMaterial('win32', '10.0.22631')).toBe(true);
  // Windows 10, and the first version of Windows 11.
  expect(hasWindowMaterial('win32', '10.0.19045')).toBe(false);
  expect(hasWindowMaterial('win32', '10.0.22000')).toBe(false);
  expect(hasWindowMaterial('linux', '6.8.0')).toBe(false);
});
