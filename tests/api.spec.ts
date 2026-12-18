import { describe, expect, it } from 'vitest';
import { ApiError, createApi } from '../src/store/api';
import { fromOps } from '../src/store/invite';
import { memoryRepo } from '../src/store/repo';

type Call = { url: string; method: string; auth?: string; body?: any };

/** A fake server that knows no devices until one registers. */
function fakeFetch(handlers: Record<string, (body: any, known: boolean) => Response>) {
  const calls: Call[] = [];
  let known = false;
  const fetcher = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    const call: Call = { url, method: init.method!, auth: headers.authorization, body: init.body ? JSON.parse(init.body as string) : undefined };
    calls.push(call);
    const path = new URL(url).pathname;
    if (path === '/v1/devices') { known = true; return new Response(null, { status: 204 }); }
    return handlers[path]!(call.body, known);
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const unknownDevice = () => json(401, { error: 'unknown device' });

describe('server client', () => {
  it('registers a new device once, keeps its secret, and retries the call', async () => {
    const repo = memoryRepo();
    const { fetcher, calls } = fakeFetch({ '/v1/sync': (_, known) => (known ? json(200, { ops: [], cursor: 0, rejected: [] }) : unknownDevice()) });
    const api = createApi('https://api.test/', repo, 'dev1', fetcher);

    await api.transport({ deviceId: 'dev1', cursor: 0, ops: [] });
    await api.transport({ deviceId: 'dev1', cursor: 0, ops: [] });

    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(['/v1/sync', '/v1/devices', '/v1/sync', '/v1/sync']);
    const secret = await repo.getMeta<string>('deviceSecret');
    expect(secret).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    expect(calls[1]!.body).toEqual({ deviceId: 'dev1', secret });
    expect(calls[2]!.auth).toBe(`Device dev1.${secret}`);
  });

  it('reuses the same secret after a restart', async () => {
    const repo = memoryRepo();
    const { fetcher, calls } = fakeFetch({ '/v1/sync': () => json(200, { ops: [], cursor: 0, rejected: [] }) });
    await createApi('https://api.test', repo, 'dev1', fetcher).transport({ deviceId: 'dev1', cursor: 0, ops: [] });
    await createApi('https://api.test', repo, 'dev1', fetcher).transport({ deviceId: 'dev1', cursor: 0, ops: [] });
    expect(calls[0]!.auth).toBe(calls[1]!.auth);
  });

  it('does not loop when the server keeps saying it does not know the device', async () => {
    const { fetcher, calls } = fakeFetch({ '/v1/sync': unknownDevice });
    const api = createApi('https://api.test', memoryRepo(), 'dev1', fetcher);
    await expect(api.transport({ deviceId: 'dev1', cursor: 0, ops: [] })).rejects.toBeInstanceOf(ApiError);
    expect(calls).toHaveLength(3);
  });

  it('turns server refusals into errors the app can explain', async () => {
    const { fetcher } = fakeFetch({
      '/v1/trips/t1/invite': () => json(403, { error: 'Only the trip\'s owner can do that.' }),
      '/v1/join': () => json(404, { error: 'That link does not work any more.' }),
    });
    const api = createApi('https://api.test', memoryRepo(), 'dev1', fetcher);
    await expect(api.invite('t1')).rejects.toMatchObject({ status: 403 });
    await expect(api.join('gone')).rejects.toMatchObject({ status: 404 });
  });

  it('keeps the server order numbers when joining by link, and drops them for pasted links', () => {
    const ops = [
      { id: 'a', type: 'trip.create', name: 'Pai', tripId: 't', deviceId: 'd', clock: 1, at: '2026-12-18T10:00:00.000Z', seq: 7 },
      { id: 'b', type: 'member.add', member: { id: 'm', name: 'Ann' }, tripId: 't', deviceId: 'd', clock: 2, at: '2026-12-18T10:00:00.000Z', seq: 8 },
    ];
    expect(fromOps(ops, true)!.ops.map((o) => o.seq)).toEqual([7, 8]);
    expect(fromOps(ops)!.ops.map((o) => o.seq)).toEqual([undefined, undefined]);
    expect(fromOps([...ops, { ...ops[0]!, id: 'c', tripId: 'other' }], true)).toBeNull();
  });
});
