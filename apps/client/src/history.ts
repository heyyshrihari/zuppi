import { type HistorySnapshot, NO_HISTORY } from '@voice/core';
import { desktop } from './dictation';

let current: HistorySnapshot = NO_HISTORY;
const listeners = new Set<() => void>();

function update(snapshot: HistorySnapshot): void {
  current = snapshot;
  listeners.forEach((listener) => listener());
}

/** The clipboard history as the main process reports it. Browsers never have one. */
export const history = {
  get: (): HistorySnapshot => current,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function startHistory(): void {
  desktop?.onHistory(update);
  void desktop?.getHistory().then(update);
}
