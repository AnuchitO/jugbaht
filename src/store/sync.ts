import { ref } from 'vue';
import type { Op } from '../domain/ops';
import type { Store } from './trips';

export interface SyncRequest { deviceId: string; cursor: number; ops: Op[] }
export interface SyncResponse {
  /** Everything after `cursor`, including the ops just accepted, each with `seq`. */
  ops: Op[];
  cursor: number;
  rejected: { id: string; reason: string }[];
  /** True when there is another page to fetch. */
  more?: boolean;
}
export type Transport = (request: SyncRequest) => Promise<SyncResponse>;
export type SyncStatus = 'local' | 'offline' | 'syncing' | 'synced' | 'error';

const BATCH = 200;

/** One push and pull, repeated until there is nothing left to send or fetch. */
export async function syncOnce(store: Store, transport: Transport) {
  for (;;) {
    const sent = store.pending().slice(0, BATCH);
    const cursor = (await store.repo.getMeta<number>('cursor')) ?? 0;
    const reply = await transport({ deviceId: store.deviceId, cursor, ops: sent });

    const reasons = new Map(reply.rejected.map((r) => [r.id, r.reason]));
    await store.merge([
      ...reply.ops,
      ...sent.filter((op) => reasons.has(op.id)).map((op) => ({ ...op, rejected: reasons.get(op.id)! })),
    ]);
    // Only move the cursor once the ops behind it are safely on this device.
    await store.repo.setMeta('cursor', reply.cursor);

    const settled = sent.every((op) => reasons.has(op.id) || reply.ops.some((o) => o.id === op.id));
    if (!settled) throw new Error('The server did not answer for every change.');
    if (!reply.more && !store.pending().length) return;
  }
}

/** Keeps trying in the background: on start, reconnect, return to the tab, and on a timer. */
export function createSync(store: Store, transport: Transport | null) {
  const status = ref<SyncStatus>(transport ? 'syncing' : 'local');
  if (!transport) return { status, soon: () => {}, now: () => {}, flush: async () => {} };

  let running = false;
  let again = false;
  let failures = 0;
  let timer: number | undefined;

  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, ms);
  };

  async function run() {
    if (running) { again = true; return; }
    if (!navigator.onLine) { status.value = 'offline'; return; }
    running = true;
    status.value = 'syncing';
    try {
      // Only one tab talks to the server at a time.
      const task = () => syncOnce(store, transport!);
      await (navigator.locks ? navigator.locks.request('jugbaht-sync', task) : task());
      failures = 0;
      status.value = 'synced';
      schedule(again ? 0 : 30_000);
    } catch {
      status.value = navigator.onLine ? 'error' : 'offline';
      schedule(Math.min(300_000, 2000 * 2 ** failures++));
    } finally {
      running = false;
      again = false;
    }
  }

  window.addEventListener('online', () => { failures = 0; run(); });
  window.addEventListener('offline', () => { status.value = 'offline'; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
  run();

  return {
    status,
    /** Send and fetch everything right now and wait for it, for things that need the server to know first, like an invite. */
    flush: () => {
      const task = () => syncOnce(store, transport!);
      return navigator.locks ? navigator.locks.request('jugbaht-sync', task) : task();
    },
    soon: () => schedule(800),
    /** Try again right now, such as when someone taps refresh. */
    now: () => { failures = 0; schedule(0); },
  };
}
