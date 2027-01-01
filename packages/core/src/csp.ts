/**
 * Content Security Policy of the packaged web and desktop apps. `connect-src` is the enforced list of places the app can
 * talk to: itself, and the model repository with its download hosts.
 */
export const MODEL_ORIGINS = ['https://huggingface.co', 'https://*.hf.co'] as const;

const DIRECTIVES: Record<string, readonly string[]> = {
  'default-src': ["'none'"],
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  'worker-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'"],
  'connect-src': ["'self'", ...MODEL_ORIGINS],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
};

const serialize = (directives: Record<string, readonly string[]>) =>
  Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');

/** For a `<meta>` tag, where `frame-ancestors` is not allowed. */
export const CSP_META = serialize(DIRECTIVES);
/** For the response header. */
export const CSP_HEADER = serialize({ ...DIRECTIVES, 'frame-ancestors': ["'none'"] });
