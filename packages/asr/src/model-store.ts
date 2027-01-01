/** Persistent storage of downloaded files, addressed by their SHA-256. */
export interface ModelStore {
  has(key: string): Promise<boolean>;
  get(key: string): Promise<ArrayBuffer | null>;
  put(key: string, bytes: ArrayBuffer): Promise<void>;
  delete(key: string): Promise<void>;
  /** Deletes every file except the given ones. */
  retainOnly(keys: readonly string[]): Promise<void>;
}

const DATABASE = 'models';
const STORE = 'files';

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

export class IndexedDbModelStore implements ModelStore {
  #database: Promise<IDBDatabase> | null = null;

  async has(key: string): Promise<boolean> {
    return (await this.#run('readonly', (store) => store.count(key))) > 0;
  }

  async get(key: string): Promise<ArrayBuffer | null> {
    const value: unknown = await this.#run('readonly', (store) => store.get(key));
    return value instanceof ArrayBuffer ? value : null;
  }

  async put(key: string, bytes: ArrayBuffer): Promise<void> {
    await this.#run('readwrite', (store) => store.put(bytes, key));
  }

  async delete(key: string): Promise<void> {
    await this.#run('readwrite', (store) => store.delete(key));
  }

  async retainOnly(keys: readonly string[]): Promise<void> {
    const present = await this.#run('readonly', (store) => store.getAllKeys());
    for (const key of present) {
      if (typeof key === 'string' && !keys.includes(key)) await this.delete(key);
    }
  }

  /** Resolves once the transaction is durable, not merely when the request succeeded. */
  async #run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await this.#open();
    const transaction = database.transaction(STORE, mode);
    const completed = new Promise<void>((resolve, reject) => {
      const fail = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
      transaction.oncomplete = () => resolve();
      transaction.onerror = fail;
      transaction.onabort = fail;
    });
    const [value] = await Promise.all([result(action(transaction.objectStore(STORE))), completed]);
    return value;
  }

  #open(): Promise<IDBDatabase> {
    this.#database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => {
        request.result.onclose = () => (this.#database = null);
        request.result.onversionchange = () => {
          request.result.close();
          this.#database = null;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB is unavailable'));
    }).catch((error: unknown) => {
      this.#database = null;
      throw error;
    });
    return this.#database;
  }
}
