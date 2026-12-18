import { reactive } from 'vue';
import { historyOf, inOrder, NAME_LIMITS, problem, replay, revisionOf, takePart, toTrips, type Change, type Drafts, type Field, type Op, type Version } from '../domain/ops';
import type { Expense, Payment, Trip } from '../domain/types';
import { normalizePhone } from '../domain/promptpay';
import type { Repo } from './repo';
import { changesFromV1 } from './migrate';
import { sampleChanges, SAMPLE_ID, SAMPLE_YOU } from './sample';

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

export interface JoinReport {
  added: number; changed: number; removed: number; payments: number; people: number; renamed: number;
}

const fingerprint = (e: Expense) => JSON.stringify([
  e.title, e.amount, e.on, e.paidBy, [...e.splitBetween].sort(), e.split?.mode,
  e.split && Object.entries(e.split.values).sort(),
]);
const sameExpense = (a: Expense | null, b: Expense | null) => (a && b ? fingerprint(a) === fingerprint(b) : a === b);

function difference(before: Trip | undefined, after: Trip) {
  const old = new Map(before?.expenses.map((e) => [e.id, e]));
  const now = new Set(after.expenses.map((e) => e.id));
  return {
    added: after.expenses.filter((e) => !old.has(e.id)).length,
    changed: after.expenses.filter((e) => old.has(e.id) && !sameExpense(e, old.get(e.id)!)).length,
    removed: [...old.keys()].filter((id) => !now.has(id)).length,
    payments: after.repayments.filter((r) => !before?.repayments.some((o) => o.id === r.id)).length,
    people: after.members.filter((m) => !before?.members.some((o) => o.id === m.id)).length,
    renamed: after.members.filter((m) => before?.members.some((o) => o.id === m.id && o.name !== m.name)).length,
  };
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
    /** What this device's owner last called themselves. Fills in the next new trip. */
    myName: '',
    /** How this device's owner gets paid. Never synced, never part of a trip. */
    pay: { phone: '', image: '' },
    /** Names only this device sees, by "tripId:memberId". Never synced. */
    nicknames: {} as Record<string, string>,
    /** For trips that have been shared: the clock of the newest change already sent. */
    sent: {} as Record<string, number>,
    /** The step of each expense this device's owner has looked at, per trip. Never synced. */
    seen: {} as Record<string, Record<string, string>>,
    /** Trips this device has left. They stay on the trip for everyone else; here they are hidden. Never synced. */
    left: [] as string[],
  });
  state.me = (await repo.getMeta<Record<string, string>>('me')) ?? {};
  state.myName = (await repo.getMeta<string>('myName')) ?? '';
  state.pay = (await repo.getMeta<{ phone: string; image: string }>('pay')) ?? { phone: '', image: '' };
  state.sent = (await repo.getMeta<Record<string, number>>('sent')) ?? {};
  state.nicknames = (await repo.getMeta<Record<string, string>>('nicknames')) ?? {};
  state.seen = (await repo.getMeta<Record<string, Record<string, string>>>('seen')) ?? {};
  state.left = (await repo.getMeta<string[]>('left')) ?? [];

  const isSample = (tripId: string) => drafts.get(tripId)?.sample ?? false;
  const pending = () => [...log.values()]
    .filter((op) => op.seq === undefined && !op.rejected && !isSample(op.tripId))
    .sort((a, b) => a.clock - b.clock || a.id.localeCompare(b.id));

  function refresh() {
    drafts = replay(log.values());
    state.trips = toTrips(drafts).filter((t) => !state.left.includes(t.id));
    if (!state.trips.some((t) => t.id === state.activeId)) state.activeId = state.trips[0]?.id ?? '';
    state.waiting = pending().length;
    // What was refused on a trip you have left is no longer your business.
    state.refused = [...log.values()].flatMap((op) => (op.rejected && !state.left.includes(op.tripId) ? [op.rejected] : []));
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
    // Counted within the trip, so changes elsewhere on a device cannot win an edit.
    // A new trip counts from everything here, which keeps trips in the order made.
    const all = change.type === 'trip.create';
    const clock = 1 + [...log.values()].reduce((max, o) => (all || o.tripId === tripId ? Math.max(max, o.clock) : max), 0);
    const by = state.me[tripId];
    return { ...change, id: opId, tripId, deviceId: deviceId!, ...(by ? { by } : {}), clock, at: new Date().toISOString() };
  }

  /** Validate, apply at once, then persist. Returns why it was refused, or ''. */
  function commit(tripId: string, change: Change): string {
    const op = makeOp(tripId, change);
    const why = problem(drafts, tripId, op);
    if (why) return why;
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
  // Saved trips may already say who you are even if no name was stored.
  if (!state.myName) {
    state.myName = Object.entries(state.me)
      .filter(([tripId]) => !isSample(tripId))
      .map(([tripId, memberId]) => state.trips.find((t) => t.id === tripId)?.members.find((m) => m.id === memberId)?.name)
      .find((name) => name && !isPlaceholder(name)) ?? '';
  }
  // Trips from before usernames existed get yours the first time they are opened.
  for (const t of state.trips) shareUsername(t.id);
  // Trips joined before places were claimed get theirs the first time they are opened.
  for (const t of state.trips) claim(t.id);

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

  const nameOfMember = (tripId: string, memberId: string) =>
    state.trips.find((t) => t.id === tripId)?.members.find((m) => m.id === memberId)?.name;

  /** Change one trip's entry without overwriting what another tab saved. */
  function saveEntry(key: 'me' | 'sent' | 'nicknames', tripId: string, value: string | number) {
    save(async () => {
      const stored = await repo.getMeta<Record<string, string | number>>(key);
      await repo.setMeta(key, { ...stored, [tripId]: value });
    }).then(() => options.onSaved?.());
  }

  function rememberName(tripId: string, name: string | undefined) {
    // Temporary names and the made-up people of the sample trip are not yours.
    // Your name on one trip never replaces the name you set for yourself.
    if (!name || isPlaceholder(name) || isSample(tripId) || state.myName) return;
    state.myName = name;
    save(() => repo.setMeta('myName', name));
  }

  function memberOf(tripId: string, memberId: string) {
    return state.trips.find((t) => t.id === tripId)?.members.find((m) => m.id === memberId);
  }

  /**
   * Say which member you are. The place is tied to this device, so two people cannot both be Nong;
   * the first to claim it keeps it. Returns why you cannot be them, or ''.
   */
  function setMe(tripId: string, memberId: string): string {
    const before = state.me[tripId];
    if (!isSample(tripId)) {
      const taken = memberOf(tripId, memberId)?.claimedBy;
      if (taken && taken !== deviceId) return `${nameOfMember(tripId, memberId)} is already someone else. Ask the trip's owner to free the name.`;
      // Letting go of the old place first, so only one place is yours.
      if (before && before !== memberId && memberOf(tripId, before)?.claimedBy === deviceId) {
        commit(tripId, { type: 'member.release', memberId: before });
      }
    }
    rememberName(tripId, nameOfMember(tripId, memberId));
    state.me[tripId] = memberId;
    saveEntry('me', tripId, memberId);
    claim(tripId);
    shareUsername(tripId);
    return '';
  }

  /** Record that this device is the person it says it is, once. */
  function claim(tripId: string) {
    const id = state.me[tripId];
    if (!id || isSample(tripId) || memberOf(tripId, id)?.claimedBy) return;
    if (memberOf(tripId, id)) commit(tripId, { type: 'member.claim', memberId: id });
  }

  /** Your username goes with you into every trip, next to whatever name you use there. */
  function shareUsername(tripId: string) {
    const trip = state.trips.find((t) => t.id === tripId);
    const mine = trip?.members.find((m) => m.id === state.me[tripId]);
    if (!trip || !mine || !state.myName || isSample(tripId) || mine.username === state.myName) return;
    commit(tripId, { type: 'member.username', memberId: mine.id, username: state.myName });
  }

  /**
   * A name only you see for someone, shown instead of the name they chose. Someone with a username is
   * the same person on every trip, so they keep one nickname on all of them.
   */
  function setNickname(tripId: string, memberId: string, nickname: string) {
    const clean = nickname.trim().slice(0, NAME_LIMITS.member);
    const username = usernameOf(tripId, memberId);
    const gone = username
      ? state.trips.flatMap((t) => t.members.filter((m) => m.username?.toLowerCase() === username.toLowerCase()).map((m) => `${t.id}:${m.id}`))
      : [`${tripId}:${memberId}`];
    const key = username ? personKey(username) : `${tripId}:${memberId}`;
    const apply = (names: Record<string, string>) => {
      for (const old of gone) delete names[old];
      if (clean) names[key] = clean; else delete names[key];
    };
    apply(state.nicknames);
    save(async () => {
      const stored = { ...(await repo.getMeta<Record<string, string>>('nicknames')) };
      apply(stored);
      await repo.setMeta('nicknames', stored);
    }).then(() => options.onSaved?.());
  }
  const personKey = (username: string) => `@${username.toLowerCase()}`;
  const usernameOf = (tripId: string, memberId: string) => state.trips.find((t) => t.id === tripId)?.members.find((m) => m.id === memberId)?.username ?? '';
  const nicknameOf = (tripId: string, memberId: string) => {
    const username = usernameOf(tripId, memberId);
    return state.nicknames[`${tripId}:${memberId}`] ?? (username ? state.nicknames[personKey(username)] : undefined) ?? '';
  };

  /** Another tab may have changed who you are. */
  async function reloadSettings() {
    Object.assign(state.me, await repo.getMeta<Record<string, string>>('me'));
    Object.assign(state.sent, await repo.getMeta<Record<string, number>>('sent'));
    state.myName = (await repo.getMeta<string>('myName')) ?? state.myName;
    state.nicknames = (await repo.getMeta<Record<string, string>>('nicknames')) ?? state.nicknames;
  }

  const lastClock = (tripId: string) =>
    [...log.values()].reduce((max, o) => (o.tripId === tripId ? Math.max(max, o.clock) : max), 0);

  /** A link with everything so far has been made or received. */
  function markSent(tripId: string) {
    state.sent[tripId] = lastClock(tripId);
    saveEntry('sent', tripId, state.sent[tripId]!);
  }

  /** True when a shared trip has changes of yours that no link carries yet. */
  const unsent = (tripId: string) => {
    const last = state.sent[tripId];
    return last !== undefined && state.trips.some((t) => t.id === tripId)
      && [...log.values()].some((o) => o.tripId === tripId && o.deviceId === deviceId && o.clock > last);
  };

  /** The member this device belongs to on the open trip, if they are still on it. */
  const me = () => {
    const found = active()?.members.find((m) => m.id === (state.me[state.activeId] ?? (isSample(state.activeId) ? SAMPLE_YOU : '')));
    // Someone else took this place first (two devices picked the same name); ask who you are again.
    return found && (!found.claimedBy || found.claimedBy === deviceId || isSample(state.activeId)) ? found.id : undefined;
  };

  /** Trips where a new name for yourself could be applied. */
  function renameChoices(name: string) {
    const clean = name.trim();
    return state.trips.flatMap((trip) => {
      if (isSample(trip.id)) return [];
      const mine = trip.members.find((m) => m.id === state.me[trip.id]);
      if (!mine || mine.name === clean) return [];
      const taken = trip.members.some((m) => m.id !== mine.id && m.name.toLowerCase() === clean.toLowerCase());
      // A nickname someone else gave you is theirs to keep unless you say so.
      const usual = !taken && (isPlaceholder(mine.name) || mine.name === state.myName);
      return [{ tripId: trip.id, trip: trip.name, memberId: mine.id, current: mine.name, taken, usual }];
    });
  }

  /** Set what you are called, renaming you on the chosen trips. Returns an error or ''. */
  function setProfile(name: string, tripIds: string[]): string {
    const clean = name.trim();
    if (!clean) return 'Type your name.';
    if (clean.length > NAME_LIMITS.member) return 'Keep names to 24 characters.';
    if (isPlaceholder(clean)) return 'Type your own name, not a temporary one.';
    // Every trip where you still use your usual name follows it. A name you set for one trip stays.
    for (const c of renameChoices(clean)) {
      if (!c.taken && (c.usual || tripIds.includes(c.tripId))) commit(c.tripId, { type: 'member.rename', memberId: c.memberId, name: clean });
    }
    state.myName = clean;
    save(() => repo.setMeta('myName', clean)).then(() => options.onSaved?.());
    for (const t of state.trips) shareUsername(t.id);
    return '';
  }

  /** Where people should send you money: a Thai phone number for PromptPay, and/or a QR picture of your own. */
  function setPay(phone: string, image: string): string {
    const clean = phone.trim();
    const number = clean ? normalizePhone(clean) : '';
    if (number === null) return 'Type a Thai phone number, like 081 234 5678.';
    if (!number && !image) return 'Add a phone number or a QR picture.';
    state.pay = { phone: number, image };
    save(() => repo.setMeta('pay', { phone: number, image }));
    return '';
  }

  /** A trip's history, for an invite link. The sample trip cannot be shared. */
  const invitable = (tripId: string) => (isSample(tripId) ? null : [...log.values()]
    .filter((op) => op.tripId === tripId && !op.rejected)
    .sort(inOrder)
    .map(({ seq: _, ...op }) => op as Op));

  /** Take in the ops from an invite link, open that trip and say what changed. */
  async function join(tripId: string, ops: Op[]): Promise<JoinReport> {
    // Ops already here are left alone, so opening a link twice changes nothing.
    // Plain copies: a reactive proxy cannot be written to IndexedDB.
    const fresh = ops.filter((op) => !log.has(op.id)).map((op) => JSON.parse(JSON.stringify(op)) as Op);

    // Changes made on both sides are merged by the rules in domain/ops, part by part.
    const inLink = new Set(ops.map((op) => op.id));
    const localOnly = [...log.values()].filter((op) => op.tripId === tripId && !inLink.has(op.id));

    const before = state.trips.find((t) => t.id === tripId);
    // Opening a link to a trip you left brings it back.
    if (state.left.includes(tripId)) {
      state.left = state.left.filter((id) => id !== tripId);
      refresh();
      await save(() => repo.setMeta('left', [...state.left]));
    }
    await merge(fresh);
    if (!state.trips.some((t) => t.id === tripId)) commit(tripId, { type: 'trip.restore' });
    select(tripId);
    const after = state.trips.find((t) => t.id === tripId)!;
    // What the sender has seen counts as sent; anything only here does not.
    const onlyMine = localOnly.filter((op) => op.deviceId === deviceId);
    state.sent[tripId] = onlyMine.length ? Math.min(...onlyMine.map((op) => op.clock)) - 1 : lastClock(tripId);
    saveEntry('sent', tripId, state.sent[tripId]!);
    return difference(before, after);
  }

  /** Add someone to earlier expenses. Only equal splits: uneven ones need a person to decide. */
  function include(memberId: string, expenseIds: string[]) {
    const trip = active();
    for (const e of trip?.expenses ?? []) {
      if (!expenseIds.includes(e.id) || e.split || e.splitBetween.includes(memberId)) continue;
      const expense = JSON.parse(JSON.stringify({ ...e, splitBetween: [...e.splitBetween, memberId] })) as Expense;
      commit(trip!.id, { type: 'expense.put', expense });
    }
  }

  const mineStep = (tripId: string, v: Version) => v.deviceId === deviceId || (v.by !== undefined && v.by === state.me[tripId]);

  /** The step an expense stands at now. An edit says it began here. */
  const revision = (expenseId: string) => revisionOf(drafts, state.activeId, expenseId);

  /** Everything that happened to an expense, oldest first. */
  const history = (expenseId: string) => historyOf(drafts, state.activeId, expenseId);

  /** What each expense has had happen since its owner last looked, for the quiet dot on the list. */
  function marks(tripId = state.activeId): Map<string, 'changed' | 'replaced'> {
    const out = new Map<string, 'changed' | 'replaced'>();
    const seen = state.seen[tripId];
    const trip = state.trips.find((t) => t.id === tripId);
    if (!seen || !trip || isSample(tripId)) return out;
    for (const e of trip.expenses) {
      const steps = historyOf(drafts, tripId, e.id);
      const latest = [...steps].reverse().find((v) => v.applied);
      if (!latest || latest.opId === seen[e.id]) continue;
      const lost = latest.replaced.some((r) => { const v = steps.find((x) => x.opId === r.opId); return !!v && mineStep(tripId, v); });
      if (lost) out.set(e.id, 'replaced');
      else if (!mineStep(tripId, latest)) out.set(e.id, 'changed');
    }
    return out;
  }

  /** The first time a trip is opened here, everything in it counts as already seen. */
  function catchUp(tripId: string) {
    const trip = state.trips.find((t) => t.id === tripId);
    if (!trip || state.seen[tripId]) return;
    state.seen[tripId] = Object.fromEntries(trip.expenses.flatMap((e) => { const r = revisionOf(drafts, tripId, e.id); return r ? [[e.id, r]] : []; }));
    save(() => repo.setMeta('seen', JSON.parse(JSON.stringify(state.seen)))).then(() => options.onSaved?.());
  }

  function markSeen(expenseId: string, tripId = state.activeId) {
    const r = revisionOf(drafts, tripId, expenseId);
    if (!r || state.seen[tripId]?.[expenseId] === r) return;
    (state.seen[tripId] ??= {})[expenseId] = r;
    save(() => repo.setMeta('seen', JSON.parse(JSON.stringify(state.seen))));
  }

  /** What changed in an expense since it was last looked at, and which of your own edits were replaced. */
  function news(expenseId: string, tripId = state.activeId) {
    const steps = historyOf(drafts, tripId, expenseId);
    const seenAt = steps.findIndex((v) => v.opId === state.seen[tripId]?.[expenseId]);
    const fresh = state.seen[tripId] ? steps.slice(seenAt + 1).filter((v) => v.applied && !mineStep(tripId, v)) : [];
    const lost = steps.slice(seenAt + 1).flatMap((v) => v.replaced.flatMap((r) => {
      const was = steps.find((x) => x.opId === r.opId);
      return was && mineStep(tripId, was) ? [{ field: r.field, by: v, was }] : [];
    }));
    return { fresh, lost };
  }

  /** Put an expense back to how it was at an earlier step, as a new step so nothing is erased. */
  function restoreVersion(expenseId: string, opId: string): string {
    const tripId = state.activeId;
    const v = historyOf(drafts, tripId, expenseId).find((x) => x.opId === opId);
    if (!v) return 'That version is no longer here.';
    if (!state.trips.find((t) => t.id === tripId)?.expenses.some((e) => e.id === expenseId)) commit(tripId, { type: 'expense.restore', expenseId });
    return commit(tripId, { type: 'expense.put', expense: JSON.parse(JSON.stringify(v.expense)) as Expense, ...(revisionOf(drafts, tripId, expenseId) ? { base: revisionOf(drafts, tripId, expenseId)! } : {}) });
  }

  /** Take back just one part of an earlier step, such as the title that someone else's edit replaced. */
  function restorePart(expenseId: string, opId: string, field: Field): string {
    const tripId = state.activeId;
    const v = historyOf(drafts, tripId, expenseId).find((x) => x.opId === opId);
    const now = state.trips.find((t) => t.id === tripId)?.expenses.find((e) => e.id === expenseId);
    if (!v || !now) return 'That version is no longer here.';
    const expense = JSON.parse(JSON.stringify(now)) as Expense;
    takePart(expense, v.expense, field);
    return commit(tripId, { type: 'expense.put', expense, base: revisionOf(drafts, tripId, expenseId)! });
  }

  /** What this device may do on a trip. Trips from before owners existed can be deleted by anyone. */
  function role(tripId = state.activeId) {
    const trip = state.trips.find((t) => t.id === tripId);
    const mine = tripId === state.activeId ? me() : state.me[tripId];
    const owner = !!trip?.owner && trip.owner === mine;
    return { owner, canDelete: !!trip && (!trip.owner || owner), canLeave: !!trip && !isSample(tripId) };
  }

  /**
   * Take this trip off this device. Everyone else keeps it, and you can come back with an invite link.
   * Your place is freed. Returns why you cannot, or a function that brings the trip back.
   */
  function leaveTrip(tripId: string): string | (() => void) {
    const trip = state.trips.find((t) => t.id === tripId);
    if (!trip || isSample(tripId)) return 'This trip cannot be left.';
    const mine = state.me[tripId];
    if (trip.owner && trip.owner === mine && trip.members.length > 1) {
      return 'You own this trip. Make someone else the owner first, or delete the trip.';
    }
    if (mine && memberOf(tripId, mine)?.claimedBy === deviceId) commit(tripId, { type: 'member.release', memberId: mine });
    state.left = [...state.left, tripId];
    refresh();
    save(() => repo.setMeta('left', [...state.left])).then(() => options.onSaved?.());
    return () => {
      state.left = state.left.filter((id) => id !== tripId);
      refresh();
      select(tripId);
      claim(tripId);
      save(() => repo.setMeta('left', [...state.left])).then(() => options.onSaved?.());
    };
  }

  /** Hand the trip to someone else. Returns why not, or ''. */
  function makeOwner(memberId: string): string {
    return commit(state.activeId, { type: 'trip.owner', memberId });
  }

  /** Free a name that someone's old device is still holding, so its person can take it again. */
  function freeName(memberId: string): string {
    return commit(state.activeId, { type: 'member.release', memberId });
  }

  return {
    state,
    repo,
    role,
    leaveTrip,
    makeOwner,
    freeName,
    revision,
    history,
    isMine: (v: Version) => mineStep(state.activeId, v),
    marks,
    catchUp,
    markSeen,
    news,
    restoreVersion,
    restorePart,
    me,
    setMe,
    setNickname,
    nicknameOf,
    renameChoices,
    setProfile,
    setPay,
    markSent,
    unsent,
    include,
    invitable,
    join,
    deviceId,
    active,
    select,
    merge,
    pending,
    reload: async () => {
      await merge(await repo.ops());
      await reloadSettings();
    },
    flush: () => writes,

    /**
     * `people` counts you: the first member is this device's owner, under the
     * name you last used. Everyone else gets a temporary one.
     */
    addTrip(name: string, people = 0) {
      const id = uid();
      const why = commit(id, { type: 'trip.create', name: name.trim() });
      if (why) return why;
      select(id);
      const ids = Array.from({ length: Math.min(people, MAX_NEW_PEOPLE) }, uid);
      ids.forEach((memberId, i) => {
        commit(id, { type: 'member.add', member: { id: memberId, name: (!i && state.myName) || `Person ${i + 1}` } });
      });
      if (ids[0]) {
        setMe(id, ids[0]);
        // Whoever starts a trip owns it.
        commit(id, { type: 'trip.owner', memberId: ids[0] });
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
      const why = nameProblem(trip, clean, id) || commit(trip.id, { type: 'member.rename', memberId: id, name: clean });
      if (!why && state.me[trip.id] === id) rememberName(trip.id, clean);
      return why;
    },

    removeMember(id: string): string {
      const trip = active();
      if (!trip) return '';
      const used = trip.expenses.some((e) => e.paidBy === id || e.splitBetween.includes(id))
        || trip.repayments.some((r) => r.from === id || r.to === id);
      if (used) return 'This person is part of an expense or payment. Remove those first.';
      return commit(trip.id, { type: 'member.remove', memberId: id });
    },

    /** `base` is the step the person was looking at when they began, so an edit made at the same time as someone else's can be merged. */
    saveExpense(input: Omit<Expense, 'id' | 'createdAt'>, id?: string, base?: string) {
      const old = active()?.expenses.find((e) => e.id === id);
      const expense: Expense = {
        ...input,
        splitBetween: [...input.splitBetween],
        // A plain copy: reactive proxies cannot be written to IndexedDB.
        split: input.split && { mode: input.split.mode, values: { ...input.split.values } },
        id: id ?? uid(),
        createdAt: old?.createdAt ?? new Date().toISOString(),
      };
      return commit(state.activeId, { type: 'expense.put', expense, ...(base && id ? { base } : {}) });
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
