import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, '../src/tokens.css'), 'utf8');
/** The first definition of each color; the increased-contrast overrides come later. */
const colors = new Map<string, { light: string; dark: string }>();
for (const [, name, light, dark] of css.matchAll(/--([\w-]+): light-dark\((#[\da-f]{6}), (#[\da-f]{6})\)/g)) {
  if (!colors.has(name!)) colors.set(name!, { light: light!, dark: dark! });
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

describe.each(['light', 'dark'] as const)('contrast in the %s theme', (theme) => {
  const ratio = (text: string, surface: string) => contrast(colors.get(text)![theme], colors.get(surface)![theme]);

  it.each(['canvas', 'raised', 'sunken'])('main text on %s is at least 7:1', (surface) =>
    expect(ratio('ink', surface)).toBeGreaterThanOrEqual(7),
  );
  it.each(['canvas', 'raised', 'sunken'])('supporting text on %s is at least 4.5:1', (surface) =>
    expect(ratio('ink-soft', surface)).toBeGreaterThanOrEqual(4.5),
  );
  it.each(['live', 'done', 'warn'])('status "%s" is at least 4.5:1', (status) => {
    expect(ratio(status, 'canvas')).toBeGreaterThanOrEqual(4.5);
    expect(ratio(status, 'raised')).toBeGreaterThanOrEqual(4.5);
  });
  it('labels on filled buttons are at least 4.5:1', () => {
    expect(ratio('on-ink', 'ink')).toBeGreaterThanOrEqual(4.5);
    expect(ratio('on-live', 'live')).toBeGreaterThanOrEqual(4.5);
  });
});
