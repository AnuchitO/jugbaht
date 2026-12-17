import { describe, expect, it } from 'vitest';
import { memoryRepo } from '../src/store/repo';
import { syncOnce } from '../src/store/sync';
import { createStore, type Store } from '../src/store/trips';
import { fakeServer } from './fakeServer';

/** Ann (device A) and Bo (device B) share a trip with one dinner both have already seen. */
async function trip() {
  const server = fakeServer();
  const a = await createStore(memoryRepo());
  const b = await createStore(memoryRepo());
  a.addTrip('Pai', 2);
  await syncOnce(a, server.sync);
  await syncOnce(b, server.sync);
  const tripId = a.state.activeId;
  b.select(tripId);
  const [ann, bo] = a.active()!.members.map((m) => m.id) as [string, string];
  b.setMe(tripId, bo);
  a.saveExpense({ title: 'Dinner', amount: 1000, paidBy: ann, splitBetween: [ann, bo] });
  await syncOnce(a, server.sync);
  await syncOnce(b, server.sync);
  const id = a.active()!.expenses[0]!.id;
  const edit = (s: Store, change: Partial<{ title: string; amount: number; paidBy: string }>, base = s.revision(id)) => {
    const e = s.active()!.expenses[0]!;
    return s.saveExpense({ title: e.title, amount: e.amount, paidBy: e.paidBy, splitBetween: e.splitBetween, ...change }, id, base);
  };
  const settle = async () => { for (const s of [a, b, a, b]) await syncOnce(s, server.sync); };
  return { a, b, ann, bo, id, tripId, server, edit, settle };
}
const only = (s: Store) => s.active()!.expenses[0]!;

describe('two people edit the same expense offline', () => {
  it('keeps both changes when they touched different parts', async () => {
    const { a, b, edit, settle } = await trip();
    edit(a, { amount: 1200 });
    edit(b, { title: 'Seafood dinner' });
    await settle();
    for (const s of [a, b]) expect([only(s).title, only(s).amount]).toEqual(['Seafood dinner', 1200]);
  });

  it('ends the same on both phones when they changed the same part', async () => {
    const { a, b, edit, settle } = await trip();
    edit(a, { title: 'Lunch' });
    edit(b, { title: 'Seafood' });
    await settle();
    expect(only(a)).toEqual(only(b));
  });

  it('tells the one who was replaced, and lets them take their version back', async () => {
    const { a, b, id, edit, settle } = await trip();
    edit(a, { title: 'Lunch' });
    edit(b, { title: 'Seafood' });
    await settle();
    const loser = [a, b].find((s) => s.news(id).lost.length)!;
    expect(loser).toBeDefined();
    const [lost] = loser.news(id).lost;
    expect(lost!.field).toBe('title');
    loser.restorePart(id, lost!.was.opId, 'title');
    await settle();
    expect(only(a).title).toBe(only(loser).title);
    expect(only(loser).title).toBe(lost!.was.expense.title);
  });

  it('lists who changed what, oldest first', async () => {
    const { a, b, id, edit, settle } = await trip();
    edit(a, { amount: 1200 });
    await settle();
    edit(b, { title: 'Seafood' });
    await settle();
    const steps = a.history(id);
    expect(steps.map((s) => [s.kind, s.changed])).toEqual([['added', []], ['edited', ['money']], ['edited', ['title']]]);
    expect(new Set(steps.map((s) => s.by)).size).toBe(2);
  });

  it('goes back to an earlier version as a new step, erasing nothing', async () => {
    const { a, id, edit, settle } = await trip();
    const first = a.history(id)[0]!;
    edit(a, { amount: 5000 });
    await settle();
    expect(a.restoreVersion(id, first.opId)).toBe('');
    await settle();
    expect(only(a).amount).toBe(1000);
    expect(a.history(id)).toHaveLength(3);
  });

  it('brings back a deleted expense along with an earlier version', async () => {
    const { a, id, edit, settle } = await trip();
    const first = a.history(id)[0]!;
    edit(a, { amount: 5000 });
    a.deleteExpense(id);
    await settle();
    expect(a.active()!.expenses).toHaveLength(0);
    a.restoreVersion(id, first.opId);
    await settle();
    expect(only(a).amount).toBe(1000);
  });
});

describe('what each person is told', () => {
  it('marks an expense someone else changed, until it is opened', async () => {
    const { a, b, id, edit, settle } = await trip();
    a.catchUp(a.state.activeId);
    edit(b, { title: 'Seafood' });
    await settle();
    expect(a.marks().get(id)).toBe('changed');
    a.markSeen(id);
    expect(a.marks().has(id)).toBe(false);
  });

  it('does not mark your own changes', async () => {
    const { a, id, edit, settle } = await trip();
    a.catchUp(a.state.activeId);
    edit(a, { title: 'Mine' });
    await settle();
    expect(a.marks().has(id)).toBe(false);
  });

  it('treats everything already in a trip as seen the first time it is opened', async () => {
    const { b } = await trip();
    b.catchUp(b.state.activeId);
    expect(b.marks().size).toBe(0);
  });

  it('marks an expense where your own edit was replaced', async () => {
    const { a, b, id, edit, settle } = await trip();
    a.catchUp(a.state.activeId);
    b.catchUp(b.state.activeId);
    edit(a, { title: 'Lunch' });
    edit(b, { title: 'Seafood' });
    await settle();
    expect([a, b].some((s) => s.marks().get(id) === 'replaced')).toBe(true);
  });
});

describe('the server is safe to hit twice or at once', () => {
  it('does not duplicate anything when the same sync is sent again', async () => {
    const { a, b, server, edit, settle } = await trip();
    edit(a, { amount: 1200 });
    await settle();
    const before = server.log.length;
    await settle();
    await syncOnce(a, server.sync);
    await syncOnce(b, server.sync);
    expect(server.log.length).toBe(before);
  });

  it('numbers ops one by one with no repeats when requests arrive together', async () => {
    const { a, b, server, edit } = await trip();
    for (let i = 0; i < 5; i++) { edit(a, { title: `A${i}` }); edit(b, { title: `B${i}` }); }
    await Promise.all([syncOnce(a, server.sync), syncOnce(b, server.sync)]);
    const seqs = server.log.map((o) => o.seq!);
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
  });

  it('settles two phones on the same trip after any mix of edits', async () => {
    const { a, b, edit, settle } = await trip();
    for (let i = 0; i < 4; i++) { edit(a, { amount: 1000 + i * 10 }); edit(b, { title: `T${i}` }); }
    await settle();
    expect(only(a)).toEqual(only(b));
  });
});
