import { reactive } from 'vue';
import { inOrder, NAME_LIMITS, problem, replay, toTrips, type Change, type Drafts, type Op } from '../domain/ops';
import type { Expense, Payment, Trip } from '../domain/types';
import type { Repo } from './repo';
import { changesFromV1 } from './migrate';
import { sampleChanges, SAMPLE_ID } from './sample';

/** Most people that can be added in one go. */
export const MAX_NEW_PEOPLE = 30;
/** Names given to people who have not been named yet. */
export const isPlaceholder = (name: string) => /^Person \d+( \(\d+\))?$/.test(name);

export const uid = (): string => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

interface Options {
  /** Contents of the earlier version's localStorage key, if any. */
  legacy?: string | null;
  /** Called after this device saves something, to wake other tabs and sync. */
  onSaved?: () => void;
}

export async function createStore(repo: Repo, options: Options = {}) {
  const log = new Map((await repo.ops()).map((op) => [op.id, op]));
  let deviceId = await repo.getMeta<string>('deviceId');
  if (!deviceId) await repo.setMeta('deviceId', (deviceId = uid()));
  let drafts: Drafts = new Map();

  const state = reactive({
    trips: [] as Trip[],
    activeId: (await repo.getMeta<string>('activeId')) ?? '',
    waiting: 0,
    refused: [] as string[],
    saveFailed: false,
    /** Which member is using this device, per trip. Never synced. */
    me: {} as Record<string, string>,
  });
  state.me = (await repo.getMeta<Record<string, string>>('me')) ?? {};

  const isSample = (tripId: string) => drafts.get(tripId)?.sample ?? false;
  const pending = () => [...log.values()]
    .filter((op) => op.seq === undefined && !op.rejected && !isSample(op.tripId))
    .sort((a, b) => a.clock - b.clock || a.id.localeCompare(b.id));

  function refresh() {
    drafts = replay(log.values());
    state.trips = toTrips(drafts);
    if (!state.trips.some((t) => t.id === state.activeId)) state.activeId = state.trips[0]?.id ?? '';
    state.waiting = pending().length;
    state.refused = [...log.values()].flatMap((op) => (op.rejected ? [op.rejected] : []));
  }

  // Writes run one after another so they reach disk in the order they happened.
  let writes: Promise<void> = Promise.resolve();
  function save(run: () => Promise<void>) {
    writes = writes.then(run).then(
      () => { state.saveFailed = false; },
      () => { state.saveFailed = true; },
    );
    return writes;
  }

  function makeOp(tripId: string, change: Change, opId = uid()): Op {
    const clock = 1 + [...log.values()].reduce((max, o) => Math.max(max, o.clock), 0);
    return { ...change, id: opId, tripId, deviceId: deviceId!, clock, at: new Date().toISOString() };
  }

  /** Validate, apply at once, then persist. Returns why it was refused, or ''. */
  function commit(tripId: string, change: Change): string {
    const why = problem(drafts, tripId, change);
    if (why) return why;
    const op = makeOp(tripId, change);
    log.set(op.id, op);
    refresh();
    save(() => repo.put([op])).then(() => options.onSaved?.());
    return '';
  }

  if (!log.size && !(await repo.getMeta('seeded'))) {
    const at = new Date().toISOString();
    const first = changesFromV1(options.legacy ?? null)
      ?? sampleChanges(at).map((change) => ({ tripId: SAMPLE_ID, change }));
    // Fixed ids, so two tabs opened together seed the same ops, not two copies.
    first.forEach(({ tripId, change }, i) => {
      const op = makeOp(tripId, change, `seed-${tripId}-${i}`);
      log.set(op.id, op);
    });
    await repo.put([...log.values()]);
    await repo.setMeta('seeded', true);
  }
  refresh();

  const active = () => state.trips.find((t) => t.id === state.activeId);

  function select(tripId: string) {
    state.activeId = tripId;
    save(() => repo.setMeta('activeId', tripId));
  }

  /** Take in ops from the server or another tab. Resolves once they are on disk. */
  async function merge(incoming: Op[]) {
    const changed: Op[] = [];
    for (const op of incoming) {
      const mine = log.get(op.id);
      if (mine && mine.seq === op.seq && mine.rejected === op.rejected) continue;
      // Never lose what the server already told us about an op.
      if (op.seq === undefined && (mine?.seq !== undefined || (mine?.rejected && !op.rejected))) continue;
      log.set(op.id, op);
      changed.push(op);
    }
    if (!changed.length) return;
    refresh();
    await save(() => repo.put(changed));
    if (state.saveFailed) throw new Error('Could not save to this device.');
  }

  /** "Person 3": the lowest number nobody on the trip is using. */
  function placeholder(trip: Trip | undefined) {
    const taken = new Set(trip?.members.map((m) => m.name.toLowerCase()));
    let n = 1;
    while (taken.has(`person ${n}`)) n += 1;
    return `Person ${n}`;
  }

  /** Why a person cannot be called this, or ''. */
  function nameProblem(trip: Trip, clean: string, selfId?: string) {
    if (clean.length > NAME_LIMITS.member) return 'Keep names to 24 characters.';
    return trip.members.some((m) => m.id !== selfId && m.name.toLowerCase() === clean.toLowerCase())
      ? `${clean} is already on this trip.` : '';
  }

  function setMe(tripId: string, memberId: string) {
    state.me[tripId] = memberId;
    const copy = { ...state.me };
    save(() => repo.setMeta('me', copy));
  }

  /** The member this device belongs to on the open trip, if they are still on it. */
  const me = () => active()?.members.find((m) => m.id === state.me[state.activeId])?.id;

  /** A trip's history, for an invite link. The sample trip cannot be shared. */
  const invitable = (tripId: string) => (isSample(tripId) ? null : [...log.values()]
    .filter((op) => op.tripId === tripId && !op.rejected)
    .sort(inOrder)
    .map(({ seq: _, ...op }) => op as Op));

  /** Take in the ops from an invite link and open that trip. */
  async function join(tripId: string, ops: Op[]) {
    // Ops already here are left alone, so opening a link twice changes nothing.
    // Plain copies: a reactive proxy cannot be written to IndexedDB.
    await merge(ops.filter((op) => !log.has(op.id)).map((op) => JSON.parse(JSON.stringify(op)) as Op));
    if (!state.trips.some((t) => t.id === tripId)) commit(tripId, { type: 'trip.restore' });
    select(tripId);
  }

  return {
    state,
    repo,
    me,
    setMe,
    invitable,
    join,
    deviceId,
    active,
    select,
    merge,
    pending,
    reload: async () => merge(await repo.ops()),
    flush: () => writes,

    /** `people` creates that many members with temporary names. */
    addTrip(name: string, people = 0) {
      const id = uid();
      const why = commit(id, { type: 'trip.create', name: name.trim() });
      if (why) return why;
      select(id);
      for (let n = 1; n <= Math.min(people, MAX_NEW_PEOPLE); n++) {
        commit(id, { type: 'member.add', member: { id: uid(), name: `Person ${n}` } });
      }
      return '';
    },

    renameTrip(name: string) {
      return commit(state.activeId, { type: 'trip.rename', name: name.trim() });
    },

    /** Returns a function that puts the trip back. */
    deleteTrip(id: string) {
      commit(id, { type: 'trip.delete' });
      return () => {
        commit(id, { type: 'trip.restore' });
        select(id);
      };
    },

    /** Without a name the person gets a temporary one. Returns an error message or ''. */
    addMember(name: string): string {
      const trip = active();
      if (!trip) return 'Create a trip first.';
      const clean = name.trim() || placeholder(trip);
      return nameProblem(trip, clean) || commit(trip.id, { type: 'member.add', member: { id: uid(), name: clean } });
    },

    /** Only the label changes: the id, and so every expense and payment, stays put. */
    renameMember(id: string, name: string): string {
      const trip = active();
      const clean = name.trim();
      const old = trip?.members.find((m) => m.id === id);
      // Leaving the field empty or untouched keeps the old name.
      if (!trip || !old || !clean || clean === old.name) return '';
      return nameProblem(trip, clean, id) || commit(trip.id, { type: 'member.rename', memberId: id, name: clean });
    },

    removeMember(id: string): string {
      const trip = active();
      if (!trip) return '';
      const used = trip.expenses.some((e) => e.paidBy === id || e.splitBetween.includes(id))
        || trip.repayments.some((r) => r.from === id || r.to === id);
      if (used) return 'This person is part of an expense or payment. Remove those first.';
      return commit(trip.id, { type: 'member.remove', memberId: id });
    },

    saveExpense(input: Omit<Expense, 'id' | 'createdAt'>, id?: string) {
      const old = active()?.expenses.find((e) => e.id === id);
      const expense: Expense = {
        ...input,
        splitBetween: [...input.splitBetween],
        // A plain copy: reactive proxies cannot be written to IndexedDB.
        split: input.split && { mode: input.split.mode, values: { ...input.split.values } },
        id: id ?? uid(),
        createdAt: old?.createdAt ?? new Date().toISOString(),
      };
      return commit(state.activeId, { type: 'expense.put', expense });
    },

    deleteExpense(id: string) {
      const tripId = state.activeId;
      commit(tripId, { type: 'expense.delete', expenseId: id });
      return () => { commit(tripId, { type: 'expense.restore', expenseId: id }); };
    },

    /**
     * The id describes the payment, so two people marking the same suggestion
     * while offline record it once, not twice.
     */
    /** Record money handed over, whole or in part. Returns its id, or '' if refused. */
    markPaid({ from, to, amount }: Payment): string {
      const trip = active();
      if (!trip) return '';
      const taken = new Set(trip.repayments.map((r) => r.id));
      let nth = 0;
      let id = '';
      do id = `${from}>${to}:${amount}#${nth++}`; while (taken.has(id));
      const why = commit(trip.id, { type: 'repayment.add', repayment: { id, from, to, amount, createdAt: new Date().toISOString() } });
      return why ? '' : id;
    },

    /** Returns a function that records it again. */
    undoRepayment(id: string) {
      const tripId = state.activeId;
      const old = active()?.repayments.find((r) => r.id === id);
      commit(tripId, { type: 'repayment.remove', repaymentId: id });
      return () => { if (old) commit(tripId, { type: 'repayment.add', repayment: { ...old } }); };
    },
  };
}

export type Store = Awaited<ReturnType<typeof createStore>>;
