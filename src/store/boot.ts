import { idbRepo, memoryRepo } from './repo';
import { createStore } from './trips';
import { createApi } from './api';
import { createSync } from './sync';

/** Open the database, keep tabs in step, and start syncing if a server is configured. */
export async function boot() {
  let legacy: string | null = null;
  try { legacy = localStorage.getItem('jugbaht:v1'); } catch { /* storage blocked */ }

  let durable = true;
  const repo = await idbRepo().catch(() => { durable = false; return memoryRepo(); });

  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('jugbaht') : null;
  let wake = () => {};
  const store = await createStore(repo, {
    legacy,
    onSaved: () => { channel?.postMessage('saved'); wake(); },
  });

  const url = import.meta.env.VITE_SYNC_URL as string | undefined;
  const api = url ? createApi(url, repo, store.deviceId) : null;
  const sync = createSync(store, api?.transport ?? null);
  wake = sync.soon;
  if (channel) channel.onmessage = () => { store.reload().catch(() => {}); };

  // Ask the browser not to clear the data when the device runs low on space.
  navigator.storage?.persist?.().catch(() => {});

  return { store, sync, api, durable };
}

export type App = Awaited<ReturnType<typeof boot>>;
