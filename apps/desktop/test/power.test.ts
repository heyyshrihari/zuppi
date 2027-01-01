import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { RecordingPower } from '../src/power';

function setup() {
  const awake = new Set<number>();
  let id = 0;
  const monitor = new EventEmitter();
  const stop = vi.fn();
  const power = new RecordingPower(
    { start: () => (awake.add(++id), id), stop: (blocker) => awake.delete(blocker) },
    monitor,
    stop,
  );
  return { power, awake, monitor, stop };
}

it('keeps the computer awake only while recording', () => {
  const { power, awake } = setup();
  expect(awake.size).toBe(0);
  power.setRecording(true);
  power.setRecording(true);
  expect(awake.size).toBe(1);
  power.setRecording(false);
  power.setRecording(false);
  expect(awake.size).toBe(0);
});

it.each(['suspend', 'lock-screen'])('ends a recording on %s, and does nothing without one', (event) => {
  const { power, monitor, stop } = setup();
  monitor.emit(event);
  expect(stop).not.toHaveBeenCalled();
  power.setRecording(true);
  monitor.emit(event);
  expect(stop).toHaveBeenCalledOnce();
});
