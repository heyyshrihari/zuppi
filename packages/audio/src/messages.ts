export const CAPTURE_PROCESSOR = 'capture-processor';

export type CaptureMessage =
  { readonly type: 'samples'; readonly samples: Float32Array<ArrayBuffer> } | { readonly type: 'flushed' };
