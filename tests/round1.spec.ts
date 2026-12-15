import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { breakdown, summaryText } from '../src/domain/breakdown';
import { amountProblem, parseAmount } from '../src/domain/money';
import { fill } from '../src/domain/rebalance';
import { inviteLink, readInvite } from '../src/store/invite';
import { idbRepo, memoryRepo } from '../src/store/repo';
import { createStore, type Store } from '../src/store/trips';

async function setup(people = 3) {
  const store = await createStore(memoryRepo());
  store.addTrip('Krabi', people);
  const ids = store.active()!.members.map((m) => m.id);
  store.saveExpense({ title: 'Dinner', amount: 150000, paidBy: ids[0]!, splitBetween: ids });
  return { store, ids, tripId: store.state.activeId };
}
const invite = async (s: Store, tripId: string) => {
  const url = await inviteLink(s.invitable(tripId)!, 'https://x.test/');
  return (await readInvite(url.slice(url.indexOf('#'))))!;
};
const send = async (from: Store, to: Store, tripId: string) => to.join(tripId, (await invite(from, tripId)).ops);
const edit = (s: Store, amount: number) => {
  const { id, createdAt: _, ...rest } = s.active()!.expenses[0]!;
  s.saveExpense({ ...rest, amount }, id);
};

describe('amounts', () => {
  it('takes commas only as thousands separators', () => {
    expect(parseAmount('1,200')).toBe(120000);
    expect(parseAmount('฿12,345,678.5')).toBe(1234567850);
    for (const bad of ['12,50', '1,5', '1,2000', ',5']) expect(parseAmount(bad)).toBeNull();
    expect(amountProblem('12,50')).toContain('dot');
    expect(amountProblem('100000001')).toContain('most');
  });
});

describe('typed split values', () => {
  const ids = ['a', 'b', 'c'];
  it('gives the rest to people not typed yet', () => {
    expect(fill({}, ids, 1000, 'a', 400, [])).toEqual({ a: 400, b: 300, c: 300 });
  });
  it('never changes what you typed earlier', () => {
    expect(fill({ a: 400, b: 300, c: 300 }, ids, 1000, 'c', 130, ['a', 'b'])).toEqual({ a: 400, b: 300, c: 130 });
    expect(fill({ a: 400, b: 300, c: 300 }, ids, 1000, 'b', 900, ['a'])).toEqual({ a: 400, b: 900, c: 0 });
  });
});

describe('changes arriving by link', () => {
  it('says what arrived, and nothing when nothing did', async () => {
    const { store: nok, tripId } = await setup();
    const ben = await createStore(memoryRepo());
    await send(nok, ben, tripId);
    nok.saveExpense({ title: 'Parking', amount: 6000, paidBy: nok.active()!.members[0]!.id, splitBetween: [nok.active()!.members[0]!.id] });
    const first = await send(nok, ben, tripId);
    expect(first).toMatchObject({ added: 1, changed: 0, removed: 0, conflicts: [] });
    expect(await send(nok, ben, tripId)).toMatchObject({ added: 0, changed: 0, removed: 0, conflicts: [] });
  });

  it('asks when both sides changed the same expense, and the answer sticks on both', async () => {
    const { store: nok, tripId } = await setup();
    const ben = await createStore(memoryRepo());
    await send(nok, ben, tripId);
    edit(nok, 180000);
    edit(ben, 160000);
    const report = await send(ben, nok, tripId);
    expect(report.conflicts).toHaveLength(1);
    const [c] = report.conflicts;
    expect([c!.mine!.amount, c!.theirs!.amount]).toEqual([180000, 160000]);

    nok.resolve(tripId, c!.theirs, c!.expenseId);
    expect(nok.active()!.expenses[0]!.amount).toBe(160000);
    const back = await send(nok, ben, tripId);
    expect(back.conflicts).toEqual([]);
    expect(ben.active()!.expenses[0]!.amount).toBe(160000);
  });

  it('asks when one side deleted what the other changed', async () => {
    const { store: nok, tripId } = await setup();
    const ben = await createStore(memoryRepo());
    await send(nok, ben, tripId);
    ben.deleteExpense(ben.active()!.expenses[0]!.id);
    edit(nok, 180000);
    const report = await send(ben, nok, tripId);
    expect(report.conflicts).toHaveLength(1);
    expect(report.conflicts[0]!.theirs).toBeNull();
    nok.resolve(tripId, report.conflicts[0]!.mine, report.conflicts[0]!.expenseId);
    expect(nok.active()!.expenses[0]!.amount).toBe(180000);
  });

  it('does not ask about a change that simply follows yours', async () => {
    const { store: nok, tripId } = await setup();
    const ben = await createStore(memoryRepo());
    await send(nok, ben, tripId);
    edit(ben, 160000);
    expect((await send(ben, nok, tripId)).conflicts).toEqual([]);
  });

  it('knows when your own changes have not been sent', async () => {
    const { store: nok, tripId } = await setup();
    expect(nok.unsent(tripId)).toBe(false); // never shared
    nok.markSent(tripId);
    expect(nok.unsent(tripId)).toBe(false);
    edit(nok, 170000);
    expect(nok.unsent(tripId)).toBe(true);
    nok.markSent(tripId);
    expect(nok.unsent(tripId)).toBe(false);
  });
});

describe('two tabs', () => {
  it('keeps who you are from both', async () => {
    const a = await createStore(await idbRepo('tabs'));
    const b = await createStore(await idbRepo('tabs'));
    a.addTrip('Pai', 2);
    const pai = a.state.activeId;
    await a.flush();
    await b.reload();
    b.setMe('sample', b.state.trips.find((t) => t.id === 'sample')!.members[0]!.id);
    await b.flush();
    await a.reload();
    expect(a.state.me[pai]).toBeTruthy();
    expect(a.state.me.sample).toBeTruthy();
    a.renameMember(a.state.me[pai]!, 'Nat');
    await a.flush();
    await b.reload();
    expect(b.state.myName).toBe('Nat');
  });
});

describe('a late joiner', () => {
  it('can be added to earlier equal splits', async () => {
    const { store, ids } = await setup();
    store.saveExpense({ title: 'Taxi', amount: 1000, paidBy: ids[0]!, splitBetween: ids, split: { mode: 'shares', values: Object.fromEntries(ids.map((i) => [i, 100])) } });
    store.addMember('Mint');
    const mint = store.active()!.members.at(-1)!.id;
    const [dinner, taxi] = store.active()!.expenses;
    store.include(mint, [dinner!.id, taxi!.id]);
    expect(store.active()!.expenses[0]!.splitBetween).toContain(mint);
    expect(store.active()!.expenses[1]!.splitBetween).not.toContain(mint); // uneven: edit by hand
  });
});

describe('wording', () => {
  it('says "you" only to you', async () => {
    const { store, ids } = await setup();
    store.markPaid({ from: ids[1]!, to: ids[0]!, amount: 100 });
    const labels = (me?: string) => breakdown(store.active()!, ids[0]!, me).map((l) => l.label);
    expect(labels(ids[0])).toContain('Person 2 paid you back');
    expect(labels(ids[2])).toContain('Person 2 paid Person 1 back');
  });

  it('keeps the group message short unless asked for detail', async () => {
    const { store } = await setup();
    const short = summaryText(store.active()!);
    expect(short).toContain('Person 2 pays Person 1 ฿500');
    expect(short).not.toContain('Dinner');
    expect(summaryText(store.active()!, undefined, true)).toContain('Dinner');
  });
});
