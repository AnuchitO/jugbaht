import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { balances } from '../src/domain/settle';
import { idbRepo, memoryRepo } from '../src/store/repo';
import { createStore } from '../src/store/trips';

const open = async () => createStore(memoryRepo());

describe('store', () => {
  it('seeds a sample trip on the first visit, and never queues it for sync', async () => {
    const store = await open();
    expect(store.active()?.name).toContain('sample');
    expect(store.pending()).toEqual([]);
  });

  it('queues real changes for the server', async () => {
    const store = await open();
    store.addTrip('Pai');
    store.addMember('Nong');
    expect(store.pending().map((o) => o.type)).toEqual(['trip.create', 'member.add']);
    expect(store.state.waiting).toBe(2);
  });

  it('refuses invalid input and records nothing', async () => {
    const store = await open();
    store.addTrip('Pai');
    expect(store.addTrip('  ')).not.toBe('');
    expect(store.saveExpense({ title: 'x', amount: 100, paidBy: 'ghost', splitBetween: ['ghost'] })).toContain('not on the trip');
    expect(store.saveExpense({ title: 'x', amount: 1.5, paidBy: 'ghost', splitBetween: ['ghost'] })).not.toBe('');
    expect(store.pending()).toHaveLength(1);
  });

  it('stays empty after every trip is deleted', async () => {
    const repo = memoryRepo();
    const store = await createStore(repo);
    store.deleteTrip('sample');
    await store.flush();
    expect((await createStore(repo)).state.trips).toEqual([]);
  });

  it('keeps data in IndexedDB across a reload', async () => {
    const first = await createStore(await idbRepo('reload'));
    first.addTrip('Pai');
    first.addMember('Nong');
    await first.flush();
    const second = await createStore(await idbRepo('reload'));
    expect(second.active()?.members.map((m) => m.name)).toEqual(['Nong']);
    expect(second.deviceId).toBe(first.deviceId);
  });

  it('does not lose writes when two tabs share the database', async () => {
    const a = await createStore(await idbRepo('tabs'));
    const b = await createStore(await idbRepo('tabs'));
    a.addMember('Ann');
    b.addMember('Ben');
    await Promise.all([a.flush(), b.flush()]);
    await a.reload();
    expect(a.active()?.members).toHaveLength(6);
  });

  it('brings over trips saved by the earlier version', async () => {
    const legacy = JSON.stringify({
      trips: [{
        id: 't1', name: 'Old trip', repayments: [], createdAt: '',
        members: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
        expenses: [{ id: 'e', title: 'Fuel', amount: 1000, paidBy: 'a', splitBetween: ['a', 'b'], createdAt: '' }],
      }],
    });
    const store = await createStore(memoryRepo(), { legacy });
    expect(store.active()?.name).toBe('Old trip');
    expect([...balances(store.active()!).values()]).toEqual([500, -500]);
  });

  it('restores a deleted expense in place', async () => {
    const store = await open();
    store.deleteExpense('e2')();
    expect(store.active()?.expenses.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  it('can undo and redo the same payment', async () => {
    const store = await open();
    const payment = { from: 'tom', to: 'nong', amount: 100 };
    store.undoRepayment(store.markPaid(payment));
    store.markPaid(payment);
    expect(store.active()?.repayments).toHaveLength(1);
    store.markPaid(payment);
    expect(store.active()?.repayments).toHaveLength(2);
  });

  it('keeps partial payments apart when ids are long', async () => {
    const store = await open();
    store.addTrip('Pai');
    store.addMember('Ann');
    store.addMember('Ben');
    const [ann, ben] = store.active()!.members.map((m) => m.id) as [string, string];
    store.saveExpense({ title: 'Taxi', amount: 1_000_000, paidBy: ann, splitBetween: [ann, ben] });
    for (const amount of [125_000, 125_001, 125_000]) store.markPaid({ from: ben, to: ann, amount });
    expect(store.active()!.repayments.map((r) => r.amount)).toEqual([125_000, 125_001, 125_000]);
    expect(balances(store.active()!).get(ben)).toBe(-124_999);
  });

  it('records again after an earlier identical payment was undone', async () => {
    const store = await open();
    const payment = { from: 'tom', to: 'nong', amount: 100 };
    const first = store.markPaid(payment);
    store.markPaid(payment);
    const redo = store.undoRepayment(first);
    store.markPaid(payment);
    expect(store.active()!.repayments).toHaveLength(2);
    redo();
    expect(store.active()!.repayments).toHaveLength(2);
  });

  it('saves an uneven split and refuses one that does not add up', async () => {
    const store = await createStore(await idbRepo('splits'));
    const input = { title: 'Room', amount: 1000, paidBy: 'nong', splitBetween: ['nong', 'kob'] };
    expect(store.saveExpense({ ...input, split: { mode: 'exact', values: { nong: 900, kob: 50 } } })).toContain('add up');
    expect(store.saveExpense({ ...input, split: { mode: 'percent', values: { nong: 10000 } } })).not.toBe('');
    expect(store.saveExpense({ ...input, split: reactive({ mode: 'exact' as const, values: { nong: 900, kob: 100 } }) })).toBe('');
    await store.flush();
    expect(store.state.saveFailed).toBe(false);
    const reloaded = await createStore(await idbRepo('splits'));
    expect(reloaded.active()!.expenses.at(-1)!.split).toEqual({ mode: 'exact', values: { nong: 900, kob: 100 } });
  });

  it('creates a trip with temporary names', async () => {
    const store = await open();
    store.addTrip('Pai', 3);
    expect(store.active()!.members.map((m) => m.name)).toEqual(['Person 1', 'Person 2', 'Person 3']);
    store.addMember('');
    expect(store.active()!.members.at(-1)!.name).toBe('Person 4');
  });

  it('renames without changing who paid or owes', async () => {
    const store = await open();
    store.addTrip('Pai', 2);
    const [one, two] = store.active()!.members.map((m) => m.id) as [string, string];
    store.saveExpense({ title: 'Taxi', amount: 1000, paidBy: one, splitBetween: [one, two] });
    const before = [...balances(store.active()!)];
    expect(store.renameMember(one, ' Ann ')).toBe('');
    expect(store.active()!.members[0]).toEqual({ id: one, name: 'Ann', slot: 0 });
    expect([...balances(store.active()!)]).toEqual(before);
    expect(store.renameMember(two, 'ann')).toContain('already');
    expect(store.renameMember(two, '   ')).toBe('');
    expect(store.active()!.members[1]!.name).toBe('Person 2');
  });

  it('keeps each person in the same colour slot when someone leaves', async () => {
    const store = await open();
    store.addTrip('Pai', 3);
    store.removeMember(store.active()!.members[0]!.id);
    expect(store.active()!.members.map((m) => m.slot)).toEqual([1, 2]);
  });
});
