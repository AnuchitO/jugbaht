import { describe, expect, it } from 'vitest';
import { memoryRepo } from '../src/store/repo';
import { syncOnce } from '../src/store/sync';
import { createStore } from '../src/store/trips';
import { fakeServer } from './fakeServer';

/** Ann starts a trip on phone A and shares it with Bo on phone B. */
async function shared() {
  const server = fakeServer();
  const a = await createStore(memoryRepo());
  const b = await createStore(memoryRepo());
  a.addTrip('Pai', 3);
  await syncOnce(a, server.sync);
  await syncOnce(b, server.sync);
  const tripId = a.state.activeId;
  b.select(tripId);
  const [ann, bo, cat] = a.active()!.members.map((m) => m.id) as [string, string, string];
  const settle = async () => { for (const s of [a, b, a, b]) await syncOnce(s, server.sync); };
  return { a, b, server, tripId, ann, bo, cat, settle };
}

describe('who owns a trip', () => {
  it('makes whoever starts it the owner, and records when they joined', async () => {
    const { a, ann } = await shared();
    expect(a.active()!.owner).toBe(ann);
    expect(a.role()).toMatchObject({ owner: true, canDelete: true });
    const first = a.active()!.members[0]!;
    expect(first.claimedBy).toBe(a.deviceId);
    expect(first.joinedAt).toBeTruthy();
  });

  it('lets only the owner delete the trip for everyone', async () => {
    const { a, b, bo, tripId, settle } = await shared();
    b.setMe(tripId, bo);
    await settle();
    expect(b.role()).toMatchObject({ owner: false, canDelete: false });
    b.deleteTrip(tripId);
    // The refusal is local: nothing was recorded, so the trip is still there.
    expect(b.state.trips.some((t) => t.id === tripId)).toBe(true);
    await settle();
    expect(a.state.trips.some((t) => t.id === tripId)).toBe(true);
    a.deleteTrip(tripId);
    await settle();
    expect(b.state.trips.some((t) => t.id === tripId)).toBe(false);
  });

  it('refuses a delete from someone who is not the owner when it reaches the server', async () => {
    const { server, tripId, bo } = await shared();
    const forged = { type: 'trip.delete', id: 'x1', tripId, deviceId: 'evil', by: bo, clock: 99, at: new Date().toISOString() } as const;
    const res = await server.sync({ deviceId: 'evil', cursor: 0, ops: [forged] });
    expect(res.rejected[0]?.reason).toContain('owner');
  });

  it('leaves trips from before owners existed deletable by anyone', async () => {
    const store = await createStore(memoryRepo());
    store.addTrip('Old');
    expect(store.active()!.owner).toBeUndefined();
    expect(store.role().canDelete).toBe(true);
  });

  it('hands the trip over only from the owner', async () => {
    const { a, b, bo, tripId, settle } = await shared();
    b.setMe(tripId, bo);
    await settle();
    expect(b.makeOwner(bo)).toContain('Only the owner');
    expect(a.makeOwner(bo)).toBe('');
    await settle();
    expect(b.role().owner).toBe(true);
    expect(a.role().owner).toBe(false);
  });
});

describe('taking a place on a trip', () => {
  it('lets the first device keep a name and refuses the second', async () => {
    const { a, b, ann, tripId, settle } = await shared();
    await settle();
    expect(b.setMe(tripId, ann)).toContain('already someone else');
    expect(b.me()).toBeUndefined();
    expect(a.me()).toBe(ann);
  });

  it('asks the loser to choose again when two phones claimed the same name offline', async () => {
    const { a, b, bo, tripId, settle } = await shared();
    await settle();
    a.setMe(tripId, bo);
    b.setMe(tripId, bo);
    expect(b.me()).toBe(bo);
    await settle();
    const holders = [a, b].filter((s) => s.me() === bo);
    expect(holders).toHaveLength(1);
  });

  it('keeps when a person first joined even after they let go', async () => {
    const { a, b, bo, tripId, settle } = await shared();
    b.setMe(tripId, bo);
    await settle();
    const joined = a.active()!.members.find((m) => m.id === bo)!.joinedAt;
    expect(joined).toBeTruthy();
    expect(a.freeName(bo)).toBe('');
    await settle();
    const after = b.active()!.members.find((m) => m.id === bo)!;
    expect(after.claimedBy).toBeUndefined();
    expect(after.joinedAt).toBe(joined);
  });

  it('lets only the owner free someone else’s name', async () => {
    const { b, ann, bo, tripId, settle } = await shared();
    b.setMe(tripId, bo);
    await settle();
    expect(b.freeName(ann)).toContain('Only');
  });

  it('frees your old place when you say you are someone else', async () => {
    const { a, ann, bo } = await shared();
    a.setMe(a.state.activeId, bo);
    const members = a.active()!.members;
    expect(members.find((m) => m.id === ann)!.claimedBy).toBeUndefined();
    expect(members.find((m) => m.id === bo)!.claimedBy).toBe(a.deviceId);
  });
});

describe('leaving a trip', () => {
  it('hides it on this phone only, and frees the name', async () => {
    const { a, b, bo, tripId, settle } = await shared();
    b.setMe(tripId, bo);
    await settle();
    const back = b.leaveTrip(tripId);
    expect(typeof back).toBe('function');
    expect(b.state.trips.some((t) => t.id === tripId)).toBe(false);
    await settle();
    expect(a.state.trips.some((t) => t.id === tripId)).toBe(true);
    expect(a.active()!.members.find((m) => m.id === bo)!.claimedBy).toBeUndefined();
  });

  it('stays left after a reload, and comes back from an invite link', async () => {
    const { a, b, bo, tripId, settle } = await shared();
    b.setMe(tripId, bo);
    await settle();
    b.leaveTrip(tripId);
    await b.flush();
    const again = await createStore(b.repo);
    expect(again.state.trips.some((t) => t.id === tripId)).toBe(false);
    const ops = a.invitable(tripId)!;
    await again.join(tripId, ops);
    expect(again.state.trips.some((t) => t.id === tripId)).toBe(true);
  });

  it('can be undone', async () => {
    const { b, bo, tripId } = await shared();
    b.setMe(tripId, bo);
    const back = b.leaveTrip(tripId) as () => void;
    back();
    expect(b.state.trips.some((t) => t.id === tripId)).toBe(true);
    expect(b.me()).toBe(bo);
  });

  it('asks the owner to hand over first when others are on the trip', async () => {
    const { a, tripId } = await shared();
    expect(a.leaveTrip(tripId)).toContain('Make someone else the owner');
    expect(a.state.trips.some((t) => t.id === tripId)).toBe(true);
  });

  it('lets the owner leave once they are alone, and never the sample', async () => {
    const store = await createStore(memoryRepo());
    expect(store.leaveTrip('sample')).toContain('cannot');
    store.addTrip('Solo', 1);
    expect(typeof store.leaveTrip(store.state.activeId)).toBe('function');
  });
});
