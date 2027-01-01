import { AppError } from '@voice/core';
import type { ModelStore } from './model-store';
import type { ModelFile } from './registry';

export interface LoaderOptions {
  readonly store: ModelStore;
  readonly fetch?: typeof fetch;
  /** Where the app itself has a file, if it does. */
  readonly bundledUrl?: (file: ModelFile) => string | null;
  readonly attempts?: number;
  readonly retryDelayMs?: number;
  /** A download that receives nothing for this long is considered dead. */
  readonly stallTimeoutMs?: number;
}

type OnProgress = (loadedBytes: number, totalBytes: number) => void;

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const matches = async (file: ModelFile, bytes: ArrayBuffer) =>
  bytes.byteLength === file.bytes && (await sha256(bytes)) === file.sha256;

export async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Gets model files from the local store or the network. Nothing is returned or stored unless its checksum matches. */
export class ModelLoader {
  readonly #store: ModelStore;
  readonly #fetch: typeof fetch;
  readonly #bundledUrl: (file: ModelFile) => string | null;
  readonly #attempts: number;
  readonly #retryDelayMs: number;
  readonly #stallTimeoutMs: number;

  constructor(options: LoaderOptions) {
    this.#store = options.store;
    this.#fetch = options.fetch ?? ((...args) => fetch(...args));
    this.#bundledUrl = options.bundledUrl ?? (() => null);
    this.#attempts = options.attempts ?? 3;
    this.#retryDelayMs = options.retryDelayMs ?? 1000;
    this.#stallTimeoutMs = options.stallTimeoutMs ?? 30_000;
  }

  async isCached(files: readonly ModelFile[]): Promise<boolean> {
    const present = await Promise.all(
      files.map(async (file) => this.#bundledUrl(file) !== null || (await this.#store.has(file.sha256))),
    );
    return present.every(Boolean);
  }

  /** The gzipped contents of the files, in order. Only missing or damaged ones are downloaded. */
  async load(files: readonly ModelFile[], onProgress: OnProgress): Promise<ArrayBuffer[]> {
    const contents = await Promise.all(
      files.map(async (file) => (await this.#readBundled(file)) ?? (await this.#readCached(file))),
    );
    const missing = files.filter((_, index) => !contents[index]);
    if (missing.length > 0) {
      const total = missing.reduce((sum, file) => sum + file.bytes, 0);
      const loaded = new Map<ModelFile, number>();
      const report = (file: ModelFile, bytes: number) => {
        loaded.set(file, bytes);
        onProgress(
          Math.min(
            total,
            [...loaded.values()].reduce((sum, value) => sum + value, 0),
          ),
          total,
        );
      };
      onProgress(0, total);
      for (const [index, file] of files.entries()) {
        if (contents[index]) continue;
        const bytes = await this.#download(file, (count) => report(file, count));
        await this.#writeCached(file, bytes);
        contents[index] = bytes;
      }
    }
    // Languages that were turned off, and files of earlier versions of the app.
    await this.#store.retainOnly(files.map((file) => file.sha256)).catch(() => {});
    return contents as ArrayBuffer[];
  }

  async clear(): Promise<void> {
    await this.#store.retainOnly([]);
  }

  /** Checked like a download. If the app is damaged, the file is downloaded instead. */
  async #readBundled(file: ModelFile): Promise<ArrayBuffer | null> {
    const url = this.#bundledUrl(file);
    if (!url) return null;
    try {
      const response = await this.#fetch(url);
      const bytes = await response.arrayBuffer();
      return response.ok && (await matches(file, bytes)) ? bytes : null;
    } catch {
      return null;
    }
  }

  async #readCached(file: ModelFile): Promise<ArrayBuffer | null> {
    try {
      const bytes = await this.#store.get(file.sha256);
      if (!bytes) return null;
      if (await matches(file, bytes)) return bytes;
      await this.#store.delete(file.sha256);
    } catch {
      // An unreadable store is the same as an empty one.
    }
    return null;
  }

  async #writeCached(file: ModelFile, bytes: ArrayBuffer): Promise<void> {
    try {
      await this.#store.put(file.sha256, bytes);
    } catch (error) {
      // Private windows and full disks: dictation still works, the next start downloads again.
      console.warn('The model could not be cached:', error instanceof Error ? error.name : 'unknown error');
    }
  }

  async #download(file: ModelFile, onBytes: (count: number) => void): Promise<ArrayBuffer> {
    for (let attempt = 1; ; attempt++) {
      try {
        const bytes = await this.#fetchOnce(file, onBytes);
        if (await matches(file, bytes)) return bytes;
        throw new AppError('model-corrupt', 'checksum mismatch');
      } catch (error) {
        if (attempt >= this.#attempts) {
          if (error instanceof AppError) throw error;
          throw new AppError('model-download-failed', String(error), { cause: error });
        }
        await new Promise((resolve) => setTimeout(resolve, this.#retryDelayMs * 2 ** (attempt - 1)));
      }
    }
  }

  async #fetchOnce(file: ModelFile, onBytes: (count: number) => void): Promise<ArrayBuffer> {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => abort.abort(new Error('download stalled')), this.#stallTimeoutMs);
    };
    alive();
    onBytes(0);
    try {
      const response = await this.#fetch(file.url, {
        signal: abort.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        // The app keeps its own verified copy.
        cache: 'no-store',
      });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      // The size is pinned, so a missing Content-Length does not matter.
      const bytes = new Uint8Array(file.bytes);
      let count = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        if (count + value.length > bytes.length) {
          abort.abort();
          throw new AppError('model-corrupt', 'more data than expected');
        }
        bytes.set(value, count);
        count += value.length;
        onBytes(count);
      }
      if (count < bytes.length) throw new Error('the connection closed early');
      return bytes.buffer;
    } finally {
      clearTimeout(timer);
    }
  }
}
