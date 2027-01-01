/** Zero crossings of the filter on each side of its center. More gives a steeper cutoff at more cost. */
const ZERO_CROSSINGS = 24;
/** Kaiser window shape: about 70 dB of stopband attenuation. */
const KAISER_BETA = 7;
/** Cutoff relative to the lower Nyquist frequency, so that the transition band ends there. */
const ROLLOFF = 0.91;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  for (let k = 1; term > sum * 1e-12; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
  }
  return sum;
}

/**
 * Streaming sample rate converter: a polyphase windowed-sinc low-pass filter.
 *
 * Keeps the filter history and the exact fractional position between calls, so the output does not depend on how the
 * input was cut into chunks. The filter delay is compensated: output sample n is the input at time n / outputRate.
 */
export class Resampler {
  readonly #up: number;
  readonly #down: number;
  readonly #half: number;
  readonly #taps: number;
  /** One row of `#taps` coefficients for each of the `#up` fractional positions. */
  readonly #filters: Float32Array;
  /** Input not consumed yet. Starts with `#half` zeros: the silence before the recording. */
  #buffer: Float32Array;
  /** Position of the next output in `#buffer`: whole input samples, and the rest in 1/`#up` samples. */
  #index: number;
  #phase = 0;
  #received = 0;
  #produced = 0;

  constructor(inputRate: number, outputRate: number) {
    for (const rate of [inputRate, outputRate]) {
      if (!Number.isInteger(rate) || rate < 4000 || rate > 768_000) throw new RangeError(`bad sample rate: ${rate}`);
    }
    const divisor = gcd(inputRate, outputRate);
    this.#up = outputRate / divisor;
    this.#down = inputRate / divisor;
    const cutoff = Math.min(1, outputRate / inputRate) * ROLLOFF;
    this.#half = Math.ceil(ZERO_CROSSINGS / cutoff);
    this.#taps = 2 * this.#half;
    this.#filters = this.#design(cutoff);
    this.#buffer = new Float32Array(this.#half);
    this.#index = this.#half;
  }

  /** Converts a chunk; returns the output samples that are complete so far. */
  process(input: Float32Array): Float32Array {
    this.#received += input.length;
    return this.#convert(input, Infinity);
  }

  /** Returns the samples still held back by the filter. The resampler cannot be used afterwards. */
  flush(): Float32Array {
    const total = Math.ceil((this.#received * this.#up) / this.#down);
    return this.#convert(new Float32Array(this.#half), total - this.#produced);
  }

  #convert(input: Float32Array, limit: number): Float32Array {
    const buffer = new Float32Array(this.#buffer.length + input.length);
    buffer.set(this.#buffer);
    buffer.set(input, this.#buffer.length);

    const usable = buffer.length - this.#half - this.#index;
    const available = Math.max(0, Math.ceil((usable * this.#up - this.#phase) / this.#down));
    const output = new Float32Array(Math.min(available, limit));
    for (let n = 0; n < output.length; n++) {
      const row = this.#phase * this.#taps;
      const from = this.#index - this.#half + 1;
      let sum = 0;
      for (let k = 0; k < this.#taps; k++) sum += buffer[from + k]! * this.#filters[row + k]!;
      output[n] = Math.max(-1, Math.min(1, sum));
      this.#phase += this.#down;
      this.#index += Math.floor(this.#phase / this.#up);
      this.#phase %= this.#up;
    }

    const consumed = Math.min(buffer.length, Math.max(0, this.#index - this.#half));
    this.#buffer = buffer.slice(consumed);
    this.#index -= consumed;
    this.#produced += output.length;
    return output;
  }

  #design(cutoff: number): Float32Array {
    const filters = new Float32Array(this.#up * this.#taps);
    const scale = besselI0(KAISER_BETA);
    for (let phase = 0; phase < this.#up; phase++) {
      const row = phase * this.#taps;
      let sum = 0;
      for (let k = 0; k < this.#taps; k++) {
        const x = k - this.#half + 1 - phase / this.#up;
        const angle = Math.PI * cutoff * x;
        const sinc = x === 0 ? 1 : Math.sin(angle) / angle;
        const window = besselI0(KAISER_BETA * Math.sqrt(Math.max(0, 1 - (x / this.#half) ** 2))) / scale;
        const value = sinc * window;
        filters[row + k] = value;
        sum += value;
      }
      // Every phase passes a constant signal unchanged.
      for (let k = 0; k < this.#taps; k++) filters[row + k]! /= sum;
    }
    return filters;
  }
}
