import { describe, expect, it } from 'vitest';
import { balances, settle } from '../src/domain/settle';
import { memoryRepo } from '../src/store/repo';
import { syncOnce } from '../src/store/sync';
import { createStore, type Store } from '../src/store/trips';
import { fakeServer } from './fakeServer';

type Server = ReturnType<typeof fakeServer>;

/** Two devices that both already have a trip with Nong and Kob. */
async function pair(server: Server = fakeServer()) {
  const a = await createStore(memoryRepo());
  const b = await createStore(memoryRepo());
  a.addTrip('Pai');
  a.addMember('Nong');
  a.addMember('Kob');
  await syncOnce(a, server.sync);
  await syncOnce(b, server.sync);
  const tripId = a.state.activeId;
  b.select(tripId);
  const [nong, kob] = a.active()!.members.map((m) => m.id) as [string, string];
  return { a, b, server, tripId, nong, kob };
}

const settleUp = async (server: Server, ...stores: Store[]) => {
  for (const s of [...stores, ...stores]) await syncOnce(s, server.sync);
};
const shared = (s: Store, tripId: string) => s.state.trips.find((t) => t.id === tripId);
const dinner = (nong: string, kob: string, amount = 1000) =>
  ({ title: 'Dinner', amount, paidBy: nong, splitBetween: [nong, kob] });

describe('sync between two devices', () => {
  it('merges work done offline on both', async () => {
    const { a, b, server, tripId, nong, kob } = await pair();
    a.saveExpense(dinner(nong, kob));
    b.saveExpense(dinner(kob, nong, 400));
    await settleUp(server, a, b);
    expect(shared(a, tripId)).toEqual(shared(b, tripId));
    expect(shared(a, tripId)!.expenses).toHaveLength(2);
    expect([...balances(shared(a, tripId)!).values()]).toEqual([300, -300]);
    expect(a.state.waiting + b.state.waiting).toBe(0);
  });

  it('records a payment once when both mark it offline', async () => {
    const { a, b, server, tripId, nong, kob } = await pair();
    a.saveExpense(dinner(nong, kob));
    await settleUp(server, a, b);
    for (const s of [a, b]) s.markPaid(settle(balances(s.active()!))[0]!);
    await settleUp(server, a, b);
    expect(shared(b, tripId)!.repayments).toHaveLength(1);
    expect([...balances(shared(b, tripId)!).values()]).toEqual([0, 0]);
  });

  it('keeps a person who was removed on one device and used on the other', async () => {
    const { a, b, server, tripId, nong, kob } = await pair();
    a.removeMember(kob);
    b.saveExpense(dinner(nong, kob));
    await settleUp(server, a, b);
    expect(shared(a, tripId)!.members.map((m) => m.name)).toEqual(['Nong', 'Kob']);
    expect(shared(a, tripId)).toEqual(shared(b, tripId));
  });

  it('lets a delete win over a later edit', async () => {
    const { a, b, server, tripId, nong, kob } = await pair();
    a.saveExpense(dinner(nong, kob));
    await settleUp(server, a, b);
    const id = shared(b, tripId)!.expenses[0]!.id;
    a.deleteExpense(id);
    b.saveExpense(dinner(nong, kob, 9999), id);
    await settleUp(server, a, b);
    expect(shared(b, tripId)!.expenses).toEqual([]);
  });

  it('labels two people who were added with the same name', async () => {
    const { a, b, server, tripId } = await pair();
    a.addMember('Tom');
    b.addMember('Tom');
    await settleUp(server, a, b);
    expect(shared(a, tripId)!.members.map((m) => m.name)).toEqual(['Nong', 'Kob', 'Tom', 'Tom (2)']);
  });

  it('does not duplicate anything when a reply is lost', async () => {
    const { a, server, nong, kob } = await pair();
    a.saveExpense(dinner(nong, kob));
    await expect(syncOnce(a, async (r) => {
      await server.sync(r);
      throw new Error('connection dropped');
    })).rejects.toThrow();
    expect(a.state.waiting).toBe(1);
    await syncOnce(a, server.sync);
    expect(server.log.filter((o) => o.type === 'expense.put')).toHaveLength(1);
    expect(a.state.waiting).toBe(0);
  });

  it('shows what the server refused and takes it back out', async () => {
    const { a, server, nong, kob } = await pair();
    a.saveExpense(dinner(nong, kob));
    await syncOnce(a, async (r) => ({
      ops: [], cursor: r.cursor, rejected: r.ops.map((o) => ({ id: o.id, reason: 'Trip is locked.' })),
    }));
    expect(a.state.refused).toEqual(['Trip is locked.']);
    expect(a.active()!.expenses).toEqual([]);
    expect(server.log.length).toBeGreaterThan(0);
  });

  it('fetches a long history page by page', async () => {
    const server = fakeServer(2);
    const { b, tripId } = await pair(server);
    expect(shared(b, tripId)!.members).toHaveLength(2);
  });
});
