import 'fake-indexeddb/auto';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelLoader, gunzip } from '../src/model-loader';
import { IndexedDbModelStore } from '../src/model-store';
import type { ModelFile } from '../src/registry';

const content = Uint8Array.from({ length: 5000 }, (_, n) => (n * 7) % 251);
const fileFor = (bytes: Uint8Array, name: string): ModelFile => ({
  url: `https://example.test/${name}`,
  bytes: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
});
const file = fileFor(content, 'a');
const other = fileFor(content.slice(0, 100), 'b');
const body = (url: unknown) => (url === file.url ? content : content.slice(0, 100));

const store = new IndexedDbModelStore();
const fetchMock = vi.fn<typeof fetch>();
const loader = new ModelLoader({ store, fetch: fetchMock, retryDelayMs: 1, stallTimeoutMs: 50 });

beforeEach(async () => {
  await store.retainOnly([]);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url) => new Response(body(url)));
});

describe('ModelLoader', () => {
  it('downloads once, with progress and without Content-Length, then works offline', async () => {
    const progress: number[] = [];
    const [bytes] = await loader.load([file, other], (loaded, total) => {
      expect(total).toBe(5100);
      progress.push(loaded);
    });
    expect(new Uint8Array(bytes!)).toEqual(content);
    expect(progress.at(-1)).toBe(5100);
    expect(await loader.isCached([file, other])).toBe(true);
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await loader.load([file, other], () => expect.unreachable());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries after a network error and a truncated download', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('network'));
    fetchMock.mockResolvedValueOnce(new Response(content.slice(0, 1000)));
    await loader.load([file], () => {});
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives up on a stalled download', async () => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) =>
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error)),
        ),
    );
    await expect(loader.load([file], () => {})).rejects.toMatchObject({ code: 'model-download-failed' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('never returns or stores data with a wrong checksum', async () => {
    fetchMock.mockImplementation(async () => new Response(content.map((byte) => byte ^ 1)));
    await expect(loader.load([file], () => {})).rejects.toMatchObject({ code: 'model-corrupt' });
    fetchMock.mockImplementation(async () => new Response(new Uint8Array(9000)));
    await expect(loader.load([file], () => {})).rejects.toMatchObject({ code: 'model-corrupt' });
    expect(await loader.isCached([file])).toBe(false);
  });

  it('replaces a corrupt cache entry', async () => {
    await store.put(file.sha256, new ArrayBuffer(10));
    const [bytes] = await loader.load([file], () => {});
    expect(new Uint8Array(bytes!)).toEqual(content);
    expect((await store.get(file.sha256))?.byteLength).toBe(5000);
  });

  it('still works when nothing can be stored', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const put = vi.spyOn(store, 'put').mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
    const [bytes] = await loader.load([file], () => {});
    expect(bytes!.byteLength).toBe(5000);
    expect(warn).toHaveBeenCalledOnce();
    put.mockRestore();
    warn.mockRestore();
  });

  it('drops outdated files and clears on request', async () => {
    await store.put('old', new ArrayBuffer(1));
    await loader.load([file, other], () => {});
    expect(await store.has('old')).toBe(false);
    // A language was turned off.
    await loader.load([file], () => {});
    expect(await store.has(other.sha256)).toBe(false);
    expect(await store.has(file.sha256)).toBe(true);
    await loader.clear();
    expect(await loader.isCached([file])).toBe(false);
  });

  it('uses a file the app brought along, and downloads it if that one is damaged', async () => {
    const bundled = new ModelLoader({
      store,
      fetch: fetchMock,
      retryDelayMs: 1,
      bundledUrl: (wanted) => (wanted === file ? '/models/a' : null),
    });
    expect(await bundled.isCached([file])).toBe(true);
    expect(await bundled.isCached([file, other])).toBe(false);
    fetchMock.mockImplementation(async () => new Response(content));
    await bundled.load([file], () => expect.unreachable());
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/models/a']);
    // It is not stored a second time.
    expect(await store.has(file.sha256)).toBe(false);

    fetchMock.mockImplementation(async (url) => new Response(url === '/models/a' ? 'damaged' : content));
    const [bytes] = await bundled.load([file], () => {});
    expect(new Uint8Array(bytes!)).toEqual(content);
    expect(fetchMock).toHaveBeenLastCalledWith(file.url, expect.anything());
  });

  it('decompresses gzip', async () => {
    const zipped = Uint8Array.from(gzipSync(content));
    expect(await gunzip(zipped.buffer)).toEqual(content);
  });
});
