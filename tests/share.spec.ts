import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { breakdown, summaryText } from '../src/domain/breakdown';
import { balances } from '../src/domain/settle';
import { inviteLink, readInvite } from '../src/store/invite';
import { idbRepo, memoryRepo } from '../src/store/repo';
import { createStore, type Store } from '../src/store/trips';

async function trip(people = 3) {
  const store = await createStore(memoryRepo());
  store.addTrip('Krabi', people);
  const ids = store.active()!.members.map((m) => m.id);
  store.saveExpense({ title: 'Boat', amount: 90000, paidBy: ids[0]!, splitBetween: ids });
  return { store, ids, tripId: store.state.activeId };
}
const link = (store: Store, tripId: string) => inviteLink(store.invitable(tripId)!, 'https://x.test/');
const hash = (url: string) => url.slice(url.indexOf('#'));

describe('breakdown', () => {
  it('has lines that add up to each balance', async () => {
    const { store, ids } = await trip();
    store.saveExpense({ title: 'Taxi', amount: 10000, paidBy: ids[1]!, splitBetween: [ids[0]!, ids[2]!] });
    store.markPaid({ from: ids[2]!, to: ids[0]!, amount: 12345 });
    const t = store.active()!;
    for (const id of ids) {
      expect(breakdown(t, id).reduce((sum, l) => sum + l.change, 0)).toBe(balances(t).get(id));
    }
  });

  it('writes a message for the group, or for one person', async () => {
    const { store, ids } = await trip();
    const all = summaryText(store.active()!, undefined, true);
    expect(all).toContain('Person 2 pays Person 1 ฿300');
    expect(all).toContain('Person 1 gets ฿600');
    const one = summaryText(store.active()!, ids[1]);
    expect(one).toContain('Boat: -฿300 (Person 1 paid ฿900, own share ฿300)');
    expect(one).not.toContain('Person 3');
  });
});

describe('invite link', () => {
  it('brings the same trip, with the same ids, to another device', async () => {
    const { store, tripId } = await trip();
    const found = (await readInvite(hash(await link(store, tripId))))!;
    const friend = await createStore(memoryRepo());
    await friend.join(tripId, found.ops);
    expect(friend.active()).toEqual(store.active());
  });

  it('saves an invite that the screen is holding as reactive state', async () => {
    const { store, tripId } = await trip();
    const held = ref(await readInvite(hash(await link(store, tripId))));
    const friend = await createStore(await idbRepo('friend'));
    await friend.join(tripId, held.value!.ops);
    expect(friend.state.saveFailed).toBe(false);
    expect((await createStore(await idbRepo('friend'))).state.trips.map((t) => t.name)).toContain('Krabi');
  });

  it('merges a newer link, and a link sent back, without duplicates', async () => {
    const { store, ids, tripId } = await trip();
    const friend = await createStore(memoryRepo());
    await friend.join(tripId, (await readInvite(hash(await link(store, tripId))))!.ops);
    friend.saveExpense({ title: 'Ice', amount: 3000, paidBy: ids[1]!, splitBetween: ids });
    store.renameMember(ids[1]!, 'Ben');
    await store.join(tripId, (await readInvite(hash(await link(friend, tripId))))!.ops);
    await friend.join(tripId, (await readInvite(hash(await link(store, tripId))))!.ops);
    expect(friend.active()).toEqual(store.active());
    expect(store.active()!.expenses.map((e) => e.title)).toEqual(['Boat', 'Ice']);
    expect(store.active()!.members[1]!.name).toBe('Ben');
  });

  it('refuses damaged links and links that reach into another trip', async () => {
    const { store, tripId } = await trip();
    const good = await link(store, tripId);
    expect(await readInvite(hash(good).slice(0, -20))).toBeNull();
    expect(await readInvite('#join=not-a-trip')).toBeNull();
    const ops = store.invitable(tripId)!;
    const sneaky = [...ops, { ...ops[0]!, id: 'x', tripId: 'other' }];
    expect(await readInvite(hash(await inviteLink(sneaky, '')))).toBeNull();
  });

  it('does not share the sample trip', async () => {
    const store = await createStore(memoryRepo());
    expect(store.invitable('sample')).toBeNull();
  });

  it('stays short enough to send in a chat for a typical trip', async () => {
    const { store, ids, tripId } = await trip(6);
    for (let i = 0; i < 25; i++) store.saveExpense({ title: `Meal ${i}`, amount: 12300 + i, paidBy: ids[i % 6]!, splitBetween: ids });
    const url = await link(store, tripId);
    console.log(`link for 6 people, 26 expenses: ${url.length} characters`);
    expect(url.length).toBeLessThan(10_000);
  });

  it('remembers who is using the device', async () => {
    const repo = memoryRepo();
    const store = await createStore(repo);
    store.addTrip('Pai', 2);
    const second = store.active()!.members[1]!.id;
    store.setMe(store.state.activeId, second);
    await store.flush();
    expect((await createStore(repo)).me()).toBe(second);
  });
});
