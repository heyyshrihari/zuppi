import { expect, it } from 'vitest';
import { formatAgo } from '../src/messages';

it.each([
  [0, 'Just now'],
  // The clock was set back.
  [-5, 'Just now'],
  [1, '1 min ago'],
  [59, '59 min ago'],
  [60, '1 h ago'],
  [23 * 60 + 59, '23 h ago'],
  [24 * 60, '1 day ago'],
  [50 * 60, '2 days ago'],
])('says how long ago %i minutes were', (minutes, text) => {
  expect(formatAgo(0, minutes * 60_000)).toBe(text);
});
