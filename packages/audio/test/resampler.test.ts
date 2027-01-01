import { describe, expect, it } from 'vitest';
import { MonoChunker } from '../src/chunker';
import { Resampler } from '../src/resampler';

const OUT = 16_000;
const sine = (frequency: number, rate: number, seconds = 0.5, amplitude = 0.8) =>
  Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, n) => amplitude * Math.sin((2 * Math.PI * frequency * n) / rate),
  );

function resample(
  input: Float32Array,
  rate: number,
  chunk: (index: number) => number = () => input.length,
): Float32Array {
  const resampler = new Resampler(rate, OUT);
  const output: number[] = [];
  for (let at = 0, index = 0; at < input.length; index++) {
    const size = chunk(index);
    output.push(...resampler.process(input.subarray(at, at + size)));
    at += size;
  }
  return Float32Array.from([...output, ...resampler.flush()]);
}

/** RMS without the edges, where the signal starts and stops abruptly. */
function rms(samples: Float32Array): number {
  const middle = samples.subarray(500, samples.length - 500);
  return Math.sqrt(middle.reduce((sum, x) => sum + x * x, 0) / middle.length);
}

describe.each([44_100, 48_000, 96_000, 8_000])('resampling %i Hz to 16 kHz', (rate) => {
  it('produces the exact number of samples', () => {
    for (const length of [1, 7, 1000, rate]) {
      expect(resample(new Float32Array(length), rate)).toHaveLength(Math.ceil((length * OUT) / rate));
    }
  });

  it('reproduces a tone in phase', () => {
    const output = resample(sine(1000, rate), rate);
    const expected = sine(1000, OUT);
    for (let n = 200; n < expected.length - 200; n++) expect(Math.abs(output[n]! - expected[n]!)).toBeLessThan(0.002);
  });

  it('does not depend on how the input is cut into chunks', () => {
    const input = sine(700, rate, 0.2);
    const whole = resample(input, rate);
    expect(resample(input, rate, (index) => 1 + ((index * 37) % 211))).toEqual(whole);
    expect(resample(input, rate, () => 1)).toEqual(whole);
  });
});

describe('filter quality', () => {
  it.each([44_100, 48_000])('suppresses tones above 8 kHz at %i Hz', (rate) => {
    for (const frequency of [8_200, 9_000, 12_000, 15_000, 20_000]) {
      expect(rms(resample(sine(frequency, rate), rate))).toBeLessThan(0.0006);
    }
  });

  it('keeps speech frequencies', () => {
    for (const frequency of [100, 1000, 4000, 6000]) {
      expect(rms(resample(sine(frequency, 48_000), 48_000))).toBeCloseTo(0.8 / Math.SQRT2, 2);
    }
  });

  it('stays in range and passes a constant unchanged', () => {
    const square = Float32Array.from({ length: 4800 }, (_, n) => (n % 96 < 48 ? 1 : -1));
    expect(resample(square, 48_000).every((x) => x >= -1 && x <= 1)).toBe(true);
    expect(resample(new Float32Array(4800).fill(0.5), 48_000)[800]).toBeCloseTo(0.5, 5);
  });

  it('rejects impossible rates', () => {
    for (const rate of [0, -1, NaN, 44_100.5]) expect(() => new Resampler(rate, OUT)).toThrow(RangeError);
  });
});

describe('MonoChunker', () => {
  it('averages channels and cuts chunks across irregular blocks', () => {
    const chunks: number[][] = [];
    const chunker = new MonoChunker(4, (chunk) => chunks.push([...chunk]));
    chunker.push([Float32Array.of(1, 0, 0.5), Float32Array.of(0, 1, 0.5)]);
    chunker.push([Float32Array.of(1, -1), Float32Array.of(1, -1)]);
    chunker.push([]);
    expect(chunks).toEqual([[0.5, 0.5, 0.5, 1]]);
    chunker.flush();
    chunker.flush();
    expect(chunks[1]).toEqual([-1]);
    expect(chunks).toHaveLength(2);
  });
});
