const KEY = 'guide-seen';

/** The guide opens by itself once. Afterwards it is one click away. */
export const guideSeen = {
  get(): boolean {
    try {
      return localStorage.getItem(KEY) !== null;
    } catch {
      // Without storage it would come back at every start.
      return true;
    }
  },
  set(): void {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      // Nothing to remember it with.
    }
  },
};
