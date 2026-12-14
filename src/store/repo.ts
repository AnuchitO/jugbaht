import type { Op } from '../domain/ops';

export interface Repo {
  ops(): Promise<Op[]>;
  /** Adds or replaces ops by id, all or nothing. */
  put(ops: Op[]): Promise<void>;
  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
}

export function memoryRepo(): Repo {
  const ops = new Map<string, Op>();
  const meta = new Map<string, unknown>();
  return {
    async ops() { return [...ops.values()].map((o) => structuredClone(o)); },
    async put(list) { for (const op of list) ops.set(op.id, structuredClone(op)); },
    async getMeta<T>(key: string) { return meta.get(key) as T | undefined; },
    async setMeta(key, value) { meta.set(key, value); },
  };
}

const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function idbRepo(name = 'jugbaht'): Promise<Repo> {
  const open = indexedDB.open(name, 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('ops', { keyPath: 'id' });
    open.result.createObjectStore('meta');
  };
  const db = await done(open);

  const write = (store: string, run: (s: IDBObjectStore) => void) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
    run(tx.objectStore(store));
  });
  const read = <T>(store: string, run: (s: IDBObjectStore) => IDBRequest<T>) =>
    done(run(db.transaction(store).objectStore(store)));

  return {
    ops: () => read('ops', (s) => s.getAll() as IDBRequest<Op[]>),
    put: (list) => write('ops', (s) => { for (const op of list) s.put(op); }),
    getMeta: <T>(key: string) => read('meta', (s) => s.get(key) as IDBRequest<T | undefined>),
    setMeta: (key, value) => write('meta', (s) => { s.put(value, key); }),
  };
}
