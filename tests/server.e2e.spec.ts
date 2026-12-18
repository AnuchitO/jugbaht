/**
 * Runs the real app store against the real jugbaht-api. Skipped unless JUGBAHT_API points at one:
 *   (cd ../../../AnuchitO/jugbaht-api && PORT=8099 DB_PATH=/tmp/e2e.db go run .) &
 *   JUGBAHT_API=http://localhost:8099 bun run test tests/server.e2e.spec.ts
 */
import { describe, expect, it } from 'vitest';
import { ApiError, createApi } from '../src/store/api';
import { fromOps } from '../src/store/invite';
import { memoryRepo } from '../src/store/repo';
import { syncOnce } from '../src/store/sync';
import { createStore } from '../src/store/trips';

const url = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env.JUGBAHT_API;

async function phone() {
  const repo = memoryRepo();
  const store = await createStore(repo);
  const api = createApi(url!, repo, store.deviceId);
  return { store, api, sync: () => syncOnce(store, api.transport) };
}

describe.skipIf(!url)('app against the real server', () => {
  it('shares a trip by link, enforces the owner, and lets people leave', async () => {
    const ann = await phone();
    const bo = await phone();
    const eve = await phone();

    ann.store.addTrip('Pai', 2);
    const tripId = ann.store.state.activeId;
    await ann.sync();
    expect(ann.store.state.refused).toEqual([]);
    expect(ann.store.active()!.owner).toBe(ann.store.me());

    // Only the owner can make a link, and a stranger cannot get in without one.
    const { token } = await ann.api.invite(tripId);
    await expect(bo.api.invite(tripId)).rejects.toMatchObject({ status: 404 });
    await expect(eve.api.join('nope')).rejects.toBeInstanceOf(ApiError);

    // Bo opens the link, picks the second person, and adds an expense.
    const joined = await bo.api.join(token);
    const found = fromOps(joined.ops, true)!;
    await bo.store.join(found.trip.id, found.ops);
    const [annId, boId] = bo.store.active()!.members.map((m) => m.id) as [string, string];
    expect(bo.store.setMe(tripId, boId)).toBe('');
    bo.store.saveExpense({ title: 'Dinner', amount: 1200, paidBy: boId, splitBetween: [annId, boId] });
    await bo.sync();
    expect(bo.store.state.refused).toEqual([]);

    await ann.sync();
    expect(ann.store.active()!.expenses.map((e) => e.title)).toEqual(['Dinner']);

    // Eve took Bo's name on a copy she got some other way: the server says no.
    await expect(ann.api.invite(tripId)).resolves.toMatchObject({ token });
    const evil = await eve.api.join(token);
    const copy = fromOps(evil.ops, true)!;
    await eve.store.join(copy.trip.id, copy.ops);
    expect(eve.store.setMe(tripId, boId)).toContain('already');

    // Bo is not the owner: deleting is refused on his phone and the trip survives on the server.
    bo.store.deleteTrip(tripId);
    expect(bo.store.state.trips.some((t) => t.id === tripId)).toBe(true);

    // Bo leaves: the server stops sending him the trip and frees his name.
    const back = bo.store.leaveTrip(tripId);
    expect(typeof back).toBe('function');
    await bo.sync();
    await bo.api.leave(tripId);
    await ann.sync();
    expect(ann.store.active()!.members.find((m) => m.id === boId)!.claimedBy).toBeUndefined();

    // The owner turns the link off; a newcomer is refused.
    await ann.api.revoke(tripId);
    await expect(bo.api.join(token)).rejects.toMatchObject({ status: 404 });
  });
});
