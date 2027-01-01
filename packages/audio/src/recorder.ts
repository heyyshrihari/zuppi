import { AppError, type Recorder, type RecorderOptions, type Recording } from '@voice/core';
import { CAPTURE_PROCESSOR, type CaptureMessage } from './messages';

/** How long to wait for the last samples when stopping. */
const FLUSH_TIMEOUT_MS = 500;

export function microphoneError(error: unknown): AppError {
  const name = error instanceof Error ? error.name : '';
  const options = { cause: error };
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return new AppError('microphone-denied', name, options);
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new AppError('microphone-missing', name, options);
    case 'NotReadableError':
    case 'AbortError':
      return new AppError('microphone-busy', name, options);
    default:
      return new AppError('audio-unsupported', name || String(error), options);
  }
}

function peak(samples: Float32Array): number {
  let max = 0;
  for (const sample of samples) max = Math.max(max, Math.abs(sample));
  return Math.min(1, max);
}

/** Records the microphone through an AudioWorklet. Holds the device only between `start` and `stop`/`cancel`. */
export class MicrophoneRecorder implements Recorder {
  constructor(private readonly workletUrl: string) {}

  async start(options: RecorderOptions): Promise<Recording> {
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') {
      throw new AppError('audio-unsupported', 'getUserMedia or AudioWorklet is missing');
    }
    const stream = await this.#open(options.deviceId);
    const context = new AudioContext({ latencyHint: 'interactive' });
    const release = () => {
      for (const track of stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      context.onstatechange = null;
      if (context.state !== 'closed') void context.close();
    };

    try {
      await context.audioWorklet.addModule(this.workletUrl);
      await context.resume();
      options.signal.throwIfAborted();
      return this.#connect(context, stream, options, release);
    } catch (error) {
      release();
      throw error instanceof AppError ? error : new AppError('audio-unsupported', String(error), { cause: error });
    }
  }

  async #open(deviceId: string | null): Promise<MediaStream> {
    const audio: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: true,
      autoGainControl: true,
    };
    const request = (constraints: MediaTrackConstraints) =>
      navigator.mediaDevices.getUserMedia({ audio: constraints, video: false });
    try {
      if (!deviceId) return await request(audio);
      return await request({ ...audio, deviceId: { exact: deviceId } }).catch((error: unknown) => {
        // The chosen microphone is unplugged: use the default one.
        if (microphoneError(error).code === 'microphone-missing') return request(audio);
        throw error;
      });
    } catch (error) {
      throw microphoneError(error);
    }
  }

  #connect(context: AudioContext, stream: MediaStream, options: RecorderOptions, release: () => void): Recording {
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, CAPTURE_PROCESSOR, { numberOfInputs: 1, numberOfOutputs: 0 });
    let active = true;
    let onFlushed = () => {};
    node.port.onmessage = ({ data }: MessageEvent<CaptureMessage>) => {
      if (!active) return;
      if (data.type === 'flushed') return onFlushed();
      options.onLevel(peak(data.samples));
      options.onSamples(data.samples);
    };

    const cancel = () => {
      if (!active) return;
      active = false;
      source.disconnect();
      node.port.close();
      release();
    };
    const lose = () => {
      if (!active) return;
      cancel();
      options.onLost();
    };
    for (const track of stream.getAudioTracks()) track.onended = lose;
    node.onprocessorerror = lose;
    // The system can suspend audio, for example when the output device changes.
    context.onstatechange = () => {
      if (active && context.state !== 'running') void context.resume().catch(lose);
    };
    source.connect(node);

    return {
      sampleRate: context.sampleRate,
      cancel,
      stop: async () => {
        if (!active) return;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, FLUSH_TIMEOUT_MS);
          onFlushed = () => {
            clearTimeout(timer);
            resolve();
          };
          node.port.postMessage('stop');
        });
        cancel();
      },
    };
  }
}

/** Microphones to choose from. Browsers reveal names only after access was granted, so this can be empty. */
export async function listMicrophones(): Promise<{ id: string; label: string }[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === 'audioinput' && device.label !== '' && device.deviceId !== 'default')
    .map((device) => ({ id: device.deviceId, label: device.label }));
}
