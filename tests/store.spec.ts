import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { replay, toTrips, type Change, type Op } from '../src/domain/ops';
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

  it('puts your name on the first person of every new trip', async () => {
    const repo = await idbRepo('me');
    const store = await createStore(repo);
    store.addTrip('Pai', 2);
    expect(store.active()!.members.map((m) => m.name)).toEqual(['Person 1', 'Person 2']);
    expect(store.me()).toBe(store.active()!.members[0]!.id);
    store.renameMember(store.me()!, 'Anu');
    await store.flush();

    const later = await createStore(await idbRepo('me'));
    later.addTrip('Krabi', 3);
    expect(later.active()!.members.map((m) => m.name)).toEqual(['Anu', 'Person 2', 'Person 3']);
    expect(later.me()).toBe(later.active()!.members[0]!.id);
  });

  it('picks up your name from a trip where you already said who you are', async () => {
    const repo = await idbRepo('known');
    const store = await createStore(repo);
    store.addTrip('Pai', 2);
    store.renameMember(store.active()!.members[1]!.id, 'Ben');
    store.setMe(store.state.activeId, store.active()!.members[1]!.id);
    await store.flush();
    await repo.setMeta('myName', '');

    const later = await createStore(await idbRepo('known'));
    later.addTrip('Krabi', 2);
    expect(later.active()!.members[0]!.name).toBe('Ben');
  });

  it('does not take a name from playing with the sample trip', async () => {
    const store = await open();
    store.setMe('sample', store.active()!.members[0]!.id);
    store.addTrip('Pai', 2);
    expect(store.active()!.members[0]!.name).toBe('Person 1');
  });

  it('applies your new name to the trips where it was a temporary or your old one', async () => {
    const store = await open();
    store.addTrip('Pai', 2);
    const pai = store.state.activeId;
    store.addTrip('Krabi', 2);
    const krabi = store.state.activeId;
    store.renameMember(store.active()!.members[0]!.id, 'Boss');
    store.addTrip('Nan', 2);
    const nan = store.state.activeId;
    store.renameMember(store.active()!.members[1]!.id, 'Anu');

    const choices = store.renameChoices('Anu');
    expect(choices.map((c) => [c.trip, c.usual, c.taken])).toEqual([
      ['Pai', true, false],   // temporary name
      ['Krabi', true, false], // your current name, "Boss"
      ['Nan', false, true],   // someone else there is already Anu
    ]);
    expect(store.setProfile(' Anu ', [pai, krabi, nan])).toBe('');
    expect(store.state.myName).toBe('Anu');
    expect(store.state.trips.filter((t) => t.id !== 'sample').map((t) => t.members[0]!.name)).toEqual(['Anu', 'Anu', 'Boss']);
  });

  it('keeps one nickname for someone on every trip they share with you', async () => {
    const store = await open();
    store.setProfile('Tom', []);
    store.addTrip('Pai', 2);
    store.addTrip('Krabi', 2);
    store.addTrip('Nan', 2); // someone else, with no username
    const [pai, krabi, nan] = store.state.trips.filter((t) => t.id !== 'sample');
    const tom = (t: typeof pai) => t!.members[0]!.id;
    store.setNickname(pai!.id, tom(pai), 'Big Tom');
    expect(store.nicknameOf(krabi!.id, tom(krabi))).toBe('Big Tom');
    store.setNickname(krabi!.id, tom(krabi), 'Tommy'); // changed on the other trip, changes on both
    expect(store.nicknameOf(pai!.id, tom(pai))).toBe('Tommy');
    store.setNickname(nan!.id, nan!.members[1]!.id, 'Only here');
    expect(store.nicknameOf(pai!.id, pai!.members[1]!.id)).toBe('');
    store.setNickname(pai!.id, tom(pai), ''); // cleared everywhere
    expect(store.nicknameOf(krabi!.id, tom(krabi))).toBe('');
  });

  it('leaves a nickname someone else chose unticked', async () => {
    const store = await open();
    store.addTrip('Pai', 2);
    store.renameMember(store.active()!.members[1]!.id, 'Captain');
    store.setMe(store.state.activeId, store.active()!.members[1]!.id);
    store.state.myName = 'Anu';
    expect(store.renameChoices('Anu B')[0]).toMatchObject({ current: 'Captain', usual: false });
  });

  it('keeps a name set for one trip when your own name changes', async () => {
    const store = await open();
    store.setProfile('AnuchitO', []);
    store.addTrip('Pai', 2);
    store.addTrip('Krabi', 2);
    expect(store.active()!.members[0]!.name).toBe('AnuchitO');
    store.renameMember(store.active()!.members[0]!.id, 'Boss'); // only on Krabi
    expect(store.state.myName).toBe('AnuchitO');
    store.setProfile('Anu', []);
    const names = store.state.trips.filter((t) => t.id !== 'sample').map((t) => t.members[0]!.name);
    expect(names).toEqual(['Anu', 'Boss']);
  });

  it('refuses a name that is empty, temporary or too long', async () => {
    const store = await open();
    for (const name of ['  ', 'Person 3', 'x'.repeat(25)]) expect(store.setProfile(name, [])).not.toBe('');
    expect(store.state.myName).toBe('');
  });

  it('renames without changing who paid or owes', async () => {
    const store = await open();
    store.addTrip('Pai', 2);
    const [one, two] = store.active()!.members.map((m) => m.id) as [string, string];
    store.saveExpense({ title: 'Taxi', amount: 1000, paidBy: one, splitBetween: [one, two] });
    const before = [...balances(store.active()!)];
    expect(store.renameMember(one, ' Ann ')).toBe('');
    expect(store.active()!.members[0]).toMatchObject({ id: one, name: 'Ann', slot: 0 });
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

describe('how you get paid', () => {
  it('keeps a phone number or a picture, and refuses neither', async () => {
    const store = await createStore(memoryRepo());
    expect(store.setPay('', '')).toMatch(/phone number or a QR/);
    expect(store.setPay('12', '')).toMatch(/Thai phone/);
    expect(store.setPay('081-234-5678', '')).toBe('');
    expect(store.state.pay).toEqual({ phone: '0812345678', image: '' });
    expect(store.setPay('', 'data:image/jpeg;base64,AA')).toBe('');
    expect(store.state.pay.phone).toBe('');
  });
});

describe('ops from outside are checked field by field', () => {
  const at = '2026-12-17T10:00:00.000Z';
  const base = (change: Change, clock: number): Op => ({ ...change, id: `o${clock}`, tripId: 't', deviceId: 'd', clock, at });
  const start: Op[] = [
    base({ type: 'trip.create', name: 'Trip' }, 1),
    base({ type: 'member.add', member: { id: 'a', name: 'Ann' } }, 2),
    base({ type: 'member.add', member: { id: 'b', name: 'Bo' } }, 3),
  ];
  const expense = (extra: Record<string, unknown>) =>
    base({ type: 'expense.put', expense: { id: 'e', title: 'Tea', amount: 1000, paidBy: 'a', splitBetween: ['a', 'b'], createdAt: at, ...extra } as never }, 4);
  const expenses = (op: Op) => toTrips(replay([...start, op]))[0]!.expenses;

  it('keeps a well-formed expense', () => expect(expenses(expense({ on: '2026-12-17' }))).toHaveLength(1));
  it('drops one whose createdAt is not text', () => expect(expenses(expense({ createdAt: 5 }))).toHaveLength(0));
  it('drops one whose createdAt is not a date', () => expect(expenses(expense({ createdAt: 'x'.repeat(30) }))).toHaveLength(0));
  it('drops one with a bad day', () => expect(expenses(expense({ on: 'tomorrow' }))).toHaveLength(0));
  it('drops one with a day that does not exist', () => expect(expenses(expense({ on: '2026-02-31' }))).toHaveLength(0));
  it('keeps only the known fields', () => {
    const [kept] = expenses(expense({ evil: 'x'.repeat(1000), __proto__: { admin: true } }));
    expect(Object.keys(kept!).sort()).toEqual(['amount', 'createdAt', 'id', 'paidBy', 'splitBetween', 'title']);
  });
  it('drops a payment whose createdAt is not text', () => {
    const pay = base({ type: 'repayment.add', repayment: { id: 'r', from: 'a', to: 'b', amount: 500, createdAt: { x: 1 } } as never }, 4);
    expect(toTrips(replay([...start, pay]))[0]!.repayments).toHaveLength(0);
  });
  it('keeps only the known fields of a payment', () => {
    const pay = base({ type: 'repayment.add', repayment: { id: 'r', from: 'a', to: 'b', amount: 500, createdAt: at, note: 'x'.repeat(500) } as never }, 4);
    expect(Object.keys(toTrips(replay([...start, pay]))[0]!.repayments[0]!).sort()).toEqual(['amount', 'createdAt', 'from', 'id', 'to']);
  });
});
