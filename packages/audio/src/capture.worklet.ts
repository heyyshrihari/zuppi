import { MonoChunker } from './chunker';
import { CAPTURE_PROCESSOR, type CaptureMessage } from './messages';

// The AudioWorklet global scope is not part of TypeScript's DOM library.
declare const registerProcessor: (name: string, processor: new () => AudioWorkletProcessor) => void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

/** 43 ms at 48 kHz: well below the engine's 320 ms step, without flooding the message queue. */
const CHUNK_FRAMES = 2048;

class CaptureProcessor extends AudioWorkletProcessor {
  #running = true;
  readonly #chunker = new MonoChunker(CHUNK_FRAMES, (samples) => {
    this.port.postMessage({ type: 'samples', samples } satisfies CaptureMessage, [samples.buffer]);
  });

  constructor() {
    super();
    // The only message is the request to stop.
    this.port.onmessage = () => {
      this.#running = false;
      this.#chunker.flush();
      this.port.postMessage({ type: 'flushed' } satisfies CaptureMessage);
    };
  }

  process(inputs: Float32Array[][]): boolean {
    if (this.#running) this.#chunker.push(inputs[0] ?? []);
    return this.#running;
  }
}

registerProcessor(CAPTURE_PROCESSOR, CaptureProcessor);
