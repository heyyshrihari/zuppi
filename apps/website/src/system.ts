export type System = 'mac' | 'windows' | 'linux';

export interface Browser {
  readonly userAgent: string;
  readonly maxTouchPoints: number;
}

/** The system of the visitor, `phone` for devices that cannot run the app, or null if it cannot be told. */
export function detectSystem({ userAgent, maxTouchPoints }: Browser): System | 'phone' | null {
  // Android calls itself Linux, too.
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return 'phone';
  // iPads claim to be Macs, but no Mac has a touch screen.
  if (/Macintosh/.test(userAgent)) return maxTouchPoints > 1 ? 'phone' : 'mac';
  if (/Windows NT/.test(userAgent)) return 'windows';
  if (/Linux/.test(userAgent)) return 'linux';
  return null;
}
