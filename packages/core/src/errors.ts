export const ERROR_CODES = [
  'microphone-denied',
  'microphone-missing',
  'microphone-busy',
  'audio-unsupported',
  'model-download-failed',
  'model-corrupt',
  'model-load-failed',
  'engine-crashed',
  'recognition-failed',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** An expected failure the UI knows how to explain. `message` is for diagnostics and never holds transcript text. */
export class AppError extends Error {
  override readonly name = 'AppError';

  constructor(
    readonly code: ErrorCode,
    message: string = code,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export function toAppError(error: unknown, fallback: ErrorCode): AppError {
  if (error instanceof AppError) return error;
  return new AppError(fallback, error instanceof Error ? error.message : String(error), { cause: error });
}
