/**
 * The app's side of the server (jugbaht-api). The server decides who may read and write which
 * trip; this file only proves who this device is and asks.
 *
 * A device picks its own secret the first time and keeps it on the phone. The server stores only
 * a hash, so no one who sees the device id (it is inside shared trips) can pretend to be it.
 */
import type { Op } from '../domain/ops';
import type { Repo } from './repo';
import type { SyncRequest, SyncResponse, Transport } from './sync';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const secretText = () => btoa(String.fromCharCode(...bytes(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export interface Joined { tripId: string; ops: Op[] }

export function createApi(url: string, repo: Repo, deviceId: string, fetcher: typeof fetch = (...a) => fetch(...a)) {
  const base = url.replace(/\/$/, '');
  let secret: Promise<string> | undefined;
  const getSecret = () => (secret ??= (async () => {
    const stored = await repo.getMeta<string>('deviceSecret');
    if (stored) return stored;
    const fresh = secretText();
    await repo.setMeta('deviceSecret', fresh);
    return fresh;
  })());

  let registered: Promise<void> | undefined;
  async function register() {
    const res = await fetcher(`${base}/v1/devices`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId, secret: await getSecret() }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new ApiError(res.status, 'Could not register this device.');
  }

  async function call(method: string, path: string, body?: unknown, retried = false): Promise<Response> {
    const res = await fetcher(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Device ${deviceId}.${await getSecret()}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401 && !retried) {
      const why = await res.clone().json().catch(() => ({})) as { error?: string };
      // First contact: the server has not met this device yet.
      if (why.error === 'unknown device') {
        await (registered ??= register().catch((e) => { registered = undefined; throw e; }));
        return call(method, path, body, true);
      }
    }
    if (!res.ok) {
      const why = await res.json().catch(() => ({})) as { error?: string };
      throw new ApiError(res.status, why.error ?? `The server said ${res.status}.`);
    }
    return res;
  }

  const transport: Transport = async (request: SyncRequest): Promise<SyncResponse> =>
    (await call('POST', '/v1/sync', request)).json();

  return {
    transport,
    /** A link token anyone can use to join the trip. Only the trip's owner may ask. */
    async invite(tripId: string): Promise<{ token: string; expiresAt: string }> {
      return (await call('POST', `/v1/trips/${encodeURIComponent(tripId)}/invite`)).json();
    },
    /** Turn off every link to the trip. */
    async revoke(tripId: string) {
      await call('DELETE', `/v1/trips/${encodeURIComponent(tripId)}/invite`);
    },
    /** Trade a link token for access, and get the trip's whole history. */
    async join(token: string): Promise<Joined> {
      return (await call('POST', '/v1/join', { token })).json();
    },
    /** Stop receiving this trip and free your name there. */
    async leave(tripId: string) {
      await call('POST', `/v1/trips/${encodeURIComponent(tripId)}/leave`);
    },
  };
}

export type Api = ReturnType<typeof createApi>;
