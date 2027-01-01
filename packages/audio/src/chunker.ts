/** Mixes channels to mono by averaging them and collects fixed-size chunks. Runs in the AudioWorklet. */
export class MonoChunker {
  #chunk: Float32Array<ArrayBuffer>;
  #length = 0;

  constructor(
    private readonly size: number,
    private readonly emit: (chunk: Float32Array<ArrayBuffer>) => void,
  ) {
    this.#chunk = new Float32Array(size);
  }

  push(channels: readonly Float32Array[]): void {
    const frames = channels[0]?.length ?? 0;
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (const channel of channels) sum += channel[i] ?? 0;
      this.#chunk[this.#length++] = sum / channels.length;
      if (this.#length === this.size) this.flush();
    }
  }

  flush(): void {
    if (this.#length === 0) return;
    const chunk = this.#length === this.size ? this.#chunk : this.#chunk.slice(0, this.#length);
    // The receiver takes the buffer, so start a new one.
    this.#chunk = new Float32Array(this.size);
    this.#length = 0;
    this.emit(chunk);
  }
}
