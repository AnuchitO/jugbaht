/**
 * Every edit is an operation in an append-only log, and the trips you see are
 * computed from that log. This file is pure TypeScript so a server can import it
 * and apply exactly the same rules as the app.
 */
import { MAX_SATANG } from './money';
import type { Expense, Member, Repayment, Split, Trip } from './types';

export type Change =
  | { type: 'trip.create'; name: string; sample?: boolean }
  | { type: 'trip.rename'; name: string }
  | { type: 'trip.delete' }
  | { type: 'trip.restore' }
  | { type: 'member.add'; member: Member }
  | { type: 'member.rename'; memberId: string; name: string }
  | { type: 'member.username'; memberId: string; username: string }
  | { type: 'member.remove'; memberId: string }
  /** "This is me": ties the place to the device that said so. The first claim the server numbers wins. */
  | { type: 'member.claim'; memberId: string }
  /** Lets go of a place so someone else can take it. Its claimant or the owner may do it. */
  | { type: 'member.release'; memberId: string }
  /** Hands the trip to a member. Only the owner may, or the member themselves while nobody owns it. */
  | { type: 'trip.owner'; memberId: string }
  /** `base` is the version the person was looking at when they edited, so concurrent edits can be merged. */
  | { type: 'expense.put'; expense: Expense; base?: string }
  | { type: 'expense.delete'; expenseId: string }
  | { type: 'expense.restore'; expenseId: string }
  | { type: 'repayment.add'; repayment: Repayment }
  | { type: 'repayment.remove'; repaymentId: string };

export type Op = Change & {
  /** Unique. Sending the same op twice must have no extra effect. */
  id: string;
  tripId: string;
  deviceId: string;
  /** The person who made the change, as they are called on this trip. */
  by?: string;
  /** Orders ops that the server has not numbered yet. */
  clock: number;
  at: string;
  /** Position in the server's log. Missing until the server accepts the op. */
  seq?: number;
  /** Why the server refused the op. Refused ops are ignored. */
  rejected?: string;
};

export const NAME_LIMITS = { trip: 40, member: 24, title: 60 };
/**
 * The most one person can have in a split by shares, in hundredths. Higher
 * would push amount times weight past exact integer arithmetic.
 */
export const MAX_SHARES = 900_000;

type Deletable<T> = T & { deleted: boolean };

/** The parts of an expense that are merged on their own. Amount and split travel together: one must match the other. */
export type Field = 'title' | 'date' | 'paidBy' | 'money';
const FIELDS: Field[] = ['title', 'date', 'paidBy', 'money'];

/** One step in an expense's life, kept so people can see who changed what and go back. */
export interface Version {
  /** The op that made it. Edits name this as the version they started from. */
  opId: string;
  at: string;
  deviceId: string;
  by?: string;
  kind: 'added' | 'edited' | 'deleted' | 'restored';
  /** The expense as it stood after this step. */
  expense: Expense;
  /** What this step changed, compared with the version before it. */
  changed: Field[];
  /** False when the step could not be applied, such as an edit to something already deleted. */
  applied: boolean;
  /** Parts of a concurrent edit that this step replaced: which part, and the step it came from. */
  replaced: { field: Field; opId: string }[];
}
export interface Draft {
  id: string;
  name: string;
  createdAt: string;
  sample: boolean;
  deleted: boolean;
  owner?: string;
  members: Map<string, Deletable<Member>>;
  expenses: Map<string, Deletable<Expense>>;
  repayments: Map<string, Deletable<Repayment>>;
  history: Map<string, Version[]>;
}
export type Drafts = Map<string, Draft>;

const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const id = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 128;
/** A moment, as text the app can sort and show. */
const stamp = (value: unknown) => typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));
/** A calendar day like 2026-12-17 that really exists. */
const day = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
};
const money = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= MAX_SATANG;

function splitProblem(split: Split, people: string[], amount: number): string {
  if (!['exact', 'percent', 'shares'].includes(split?.mode) || typeof split.values !== 'object' || !split.values) {
    return 'That kind of split is not supported.';
  }
  const keys = Object.keys(split.values);
  if (keys.length !== people.length || !people.every((p) => keys.includes(p))) return 'Give everyone in the split a value.';
  const values = people.map((p) => split.values[p]!);
  if (!values.every((v) => Number.isSafeInteger(v) && v > 0)) return 'Give everyone in the split a value above 0.';
  const sum = values.reduce((a, b) => a + b, 0);
  if (split.mode === 'exact') return sum === amount ? '' : 'The amounts must add up to the total.';
  if (split.mode === 'percent') return sum === 10_000 ? '' : 'The percentages must add up to 100.';
  return values.every((v) => v <= MAX_SHARES) ? '' : 'Keep shares to 9,000 or less.';
}

/** Who is asking, which some rules need. A full `Op` already carries both. */
type Asker = { by?: string; deviceId?: string };

/** Why this change cannot be applied, or an empty string when it can. */
export function problem(drafts: Drafts, tripId: string, change: Change & Asker): string {
  const trip = drafts.get(tripId);
  if (change.type === 'trip.create') {
    return id(tripId) && text(change.name, NAME_LIMITS.trip) ? '' : 'A trip needs a name of up to 40 characters.';
  }
  if (!trip) return 'That trip does not exist.';

  switch (change.type) {
    case 'trip.rename':
      return text(change.name, NAME_LIMITS.trip) ? '' : 'A trip needs a name of up to 40 characters.';
    case 'trip.delete': case 'trip.restore':
      return trip.owner && change.by !== trip.owner ? 'Only the owner can delete this trip. You can leave it instead.' : '';
    case 'trip.owner':
      if (!trip.members.has(change.memberId)) return 'That person is not on the trip.';
      if (trip.owner) return change.by === trip.owner ? '' : 'Only the owner can hand the trip over.';
      return change.by === change.memberId ? '' : 'Only you can make yourself the owner.';
    case 'member.claim': {
      const m = trip.members.get(change.memberId);
      if (!m) return 'That person is not on the trip.';
      return m.claimedBy && m.claimedBy !== change.deviceId ? `${m.name} is already someone else.` : '';
    }
    case 'member.release': {
      const m = trip.members.get(change.memberId);
      if (!m) return 'That person is not on the trip.';
      return !m.claimedBy || m.claimedBy === change.deviceId || (trip.owner && change.by === trip.owner)
        ? '' : 'Only the person themselves or the owner can free this name.';
    }
    case 'member.add':
      return id(change.member?.id) && text(change.member.name, NAME_LIMITS.member)
        ? '' : 'A person needs a name of up to 24 characters.';
    case 'member.rename':
      if (!trip.members.has(change.memberId)) return 'That person is not on the trip.';
      return text(change.name, NAME_LIMITS.member) ? '' : 'A person needs a name of up to 24 characters.';
    case 'member.username':
      if (!trip.members.has(change.memberId)) return 'That person is not on the trip.';
      return text(change.username, NAME_LIMITS.member) ? '' : 'A username needs up to 24 characters.';
    case 'expense.put': {
      const e = change.expense;
      if (!e || !id(e.id) || !text(e.title, NAME_LIMITS.title)) return 'Say what the money was for.';
      if (!money(e.amount)) return 'Enter an amount above 0.';
      if (change.base !== undefined && !id(change.base)) return 'That edit is not valid.';
      if (!stamp(e.createdAt) || (e.on !== undefined && !day(e.on))) return 'That date is not valid.';
      if (!Array.isArray(e.splitBetween) || !e.splitBetween.length) return 'Pick at least one person to split between.';
      if (new Set(e.splitBetween).size !== e.splitBetween.length) return 'A person is listed twice in the split.';
      if (![e.paidBy, ...e.splitBetween].every((m) => trip.members.has(m))) return 'Someone in this expense is not on the trip.';
      return e.split === undefined ? '' : splitProblem(e.split, e.splitBetween, e.amount);
    }
    case 'repayment.add': {
      const r = change.repayment;
      if (!r || !id(r.id) || !money(r.amount) || r.from === r.to || !stamp(r.createdAt)) return 'That payment is not valid.';
      return trip.members.has(r.from) && trip.members.has(r.to) ? '' : 'Someone in this payment is not on the trip.';
    }
    default:
      return '';
  }
}

const sorted = <T,>(list: T[]) => [...list].sort();
/** What one part of an expense says, in a form that two equal parts always share. */
function part(e: Expense, field: Field): string {
  switch (field) {
    case 'title': return e.title.trim();
    case 'date': return e.on ?? '';
    case 'paidBy': return e.paidBy;
    case 'money':
      return JSON.stringify([e.amount, sorted(e.splitBetween), e.split?.mode, e.split && Object.entries(e.split.values).sort()]);
  }
}
const differs = (a: Expense, b: Expense, field: Field) => part(a, field) !== part(b, field);
const changedFields = (from: Expense | undefined, to: Expense) => (from ? FIELDS.filter((f) => differs(from, to, f)) : []);

/** Copy one part of an expense from another version of it. */
export function takePart(into: Expense, from: Expense, field: Field) {
  if (field === 'title') into.title = from.title;
  else if (field === 'date') { if (from.on === undefined) delete into.on; else into.on = from.on; }
  else if (field === 'paidBy') into.paidBy = from.paidBy;
  else {
    into.amount = from.amount;
    into.splitBetween = [...from.splitBetween];
    if (from.split) into.split = { mode: from.split.mode, values: { ...from.split.values } };
    else delete into.split;
  }
}

/** The known fields of an expense, copied, so nothing else rides in with an op. */
function copyOf(e: Expense, createdAt: string): Expense {
  const { id, title, amount, paidBy, splitBetween, split, on } = e;
  return {
    id, title, amount, paidBy, splitBetween: [...splitBetween],
    ...(split ? { split: { mode: split.mode, values: { ...split.values } } } : {}),
    ...(on !== undefined ? { on } : {}),
    createdAt,
  };
}

/**
 * Two people edited the same expense without seeing each other's change. Each part they
 * changed is kept; if both changed the same part, the edit the server numbered later wins
 * and the step records what it replaced, so the other person can be told and can restore it.
 */
function mergeEdit(drafts: Drafts, tripId: string, now: Expense, base: Expense, edit: Expense, steps: Version[], after: number) {
  const merged = copyOf(now, now.createdAt);
  const replaced: Version['replaced'] = [];
  for (const field of FIELDS) {
    if (!differs(base, edit, field)) continue; // The edit left this part alone.
    if (differs(base, now, field) && differs(now, edit, field)) {
      const theirs = steps.slice(after + 1).reverse().find((v) => v.applied && v.changed.includes(field));
      if (theirs) replaced.push({ field, opId: theirs.opId });
    }
    takePart(merged, edit, field);
  }
  // Amount and split are one part, so the result is whole; if anything is off, the later edit stands as written.
  const fine = !problem(drafts, tripId, { type: 'expense.put', expense: merged });
  return { expense: fine ? merged : copyOf(edit, now.createdAt), replaced };
}

const who = (op: Op) => (id(op.by) ? op.by : undefined);

function apply(drafts: Drafts, op: Op) {
  if (problem(drafts, op.tripId, op)) return;
  if (op.type === 'trip.create') {
    if (!drafts.has(op.tripId)) {
      drafts.set(op.tripId, {
        id: op.tripId, name: op.name.trim(), createdAt: op.at, sample: !!op.sample, deleted: false,
        members: new Map(), expenses: new Map(), repayments: new Map(), history: new Map(),
      });
    }
    return;
  }

  const trip = drafts.get(op.tripId)!;
  const mark = (items: Map<string, { deleted: boolean }>, key: string, deleted: boolean) => {
    const item = items.get(key);
    if (item) item.deleted = deleted;
  };

  switch (op.type) {
    case 'trip.rename': trip.name = op.name.trim(); break;
    case 'trip.delete': trip.deleted = true; break;
    case 'trip.restore': trip.deleted = false; break;
    case 'member.add':
      if (!trip.members.has(op.member.id)) {
        trip.members.set(op.member.id, { id: op.member.id, name: op.member.name.trim(), deleted: false });
      }
      break;
    case 'member.rename': trip.members.get(op.memberId)!.name = op.name.trim(); break;
    case 'member.username': trip.members.get(op.memberId)!.username = op.username.trim(); break;
    case 'member.remove': mark(trip.members, op.memberId, true); break;
    case 'member.claim': {
      const m = trip.members.get(op.memberId)!;
      m.claimedBy = op.deviceId;
      m.joinedAt ??= op.at;
      break;
    }
    case 'member.release': delete trip.members.get(op.memberId)!.claimedBy; break;
    case 'trip.owner': trip.owner = op.memberId; break;
    case 'expense.put': {
      const steps = trip.history.get(op.expense.id) ?? [];
      trip.history.set(op.expense.id, steps);
      const now = trip.expenses.get(op.expense.id);
      const step = (v: Pick<Version, 'kind' | 'expense' | 'changed' | 'applied' | 'replaced'>): Version =>
        ({ opId: op.id, at: op.at, deviceId: op.deviceId, ...(who(op) ? { by: who(op) } : {}), ...v });
      if (now?.deleted) {
        // Editing something another device deleted does not bring it back; the edit is kept in its history.
        steps.push(step({ kind: 'edited', expense: copyOf(op.expense, now.createdAt), changed: [], applied: false, replaced: [] }));
        break;
      }
      const lastApplied = steps.map((v) => v.applied).lastIndexOf(true);
      const latest = lastApplied < 0 ? undefined : steps[lastApplied]!;
      const createdAt = now?.createdAt ?? op.expense.createdAt;
      let expense = copyOf(op.expense, createdAt);
      let replaced: Version['replaced'] = [];
      const baseAt = op.base === undefined ? -1 : steps.findIndex((v) => v.opId === op.base);
      // Concurrent: the edit began from an older version than the one now standing.
      if (now && latest && baseAt >= 0 && op.base !== latest.opId) {
        ({ expense, replaced } = mergeEdit(drafts, op.tripId, copyOf(now, createdAt), steps[baseAt]!.expense, op.expense, steps, baseAt));
      }
      const before = now ? copyOf(now, createdAt) : undefined;
      steps.push(step({ kind: now ? 'edited' : 'added', expense, changed: changedFields(before, expense), applied: true, replaced }));
      trip.expenses.set(expense.id, { ...expense, deleted: false });
      break;
    }
    case 'expense.delete': case 'expense.restore': {
      const now = trip.expenses.get(op.expenseId);
      if (!now) break;
      const deleting = op.type === 'expense.delete';
      mark(trip.expenses, op.expenseId, deleting);
      const steps = trip.history.get(op.expenseId) ?? [];
      trip.history.set(op.expenseId, steps);
      const { deleted: _, ...shown } = now;
      steps.push({
        opId: op.id, at: op.at, deviceId: op.deviceId, ...(who(op) ? { by: who(op) } : {}),
        kind: deleting ? 'deleted' : 'restored', expense: copyOf(shown, now.createdAt), changed: [], applied: true, replaced: [],
      });
      break;
    }
    case 'repayment.add': {
      const { id, from, to, amount, createdAt } = op.repayment;
      trip.repayments.set(id, { id, from, to, amount, createdAt, deleted: false });
      break;
    }
    case 'repayment.remove': mark(trip.repayments, op.repaymentId, true); break;
  }
}

/** Server order first, then this device's unsent ops in the order they were made. */
export function inOrder(a: Op, b: Op): number {
  if (a.seq !== undefined || b.seq !== undefined) return (a.seq ?? Infinity) - (b.seq ?? Infinity);
  return a.clock - b.clock || a.at.localeCompare(b.at) || a.id.localeCompare(b.id);
}

export function replay(ops: Iterable<Op>): Drafts {
  const drafts: Drafts = new Map();
  for (const op of [...ops].sort(inOrder)) if (!op.rejected) apply(drafts, op);
  return drafts;
}

const live = <T extends { deleted: boolean }>(items: Map<string, T>) => [...items.values()].filter((i) => !i.deleted);
const strip = <T extends { deleted: boolean }>({ deleted: _, ...rest }: T) => rest;

export function toTrips(drafts: Drafts): Trip[] {
  return [...drafts.values()].filter((t) => !t.deleted).map((t) => {
    const expenses = live(t.expenses).map(strip);
    const repayments = live(t.repayments).map(strip);
    // Someone removed on one device but used on another has to stay, or the money won't add up.
    const used = new Set([
      ...expenses.flatMap((e) => [e.paidBy, ...e.splitBetween]),
      ...repayments.flatMap((r) => [r.from, r.to]),
    ]);
    const seen = new Map<string, number>();
    const everyone = [...t.members.values()].map((m, slot) => ({ ...m, slot }));
    const members = everyone.filter((m) => !m.deleted || used.has(m.id)).map((m) => {
      const n = (seen.get(m.name.toLowerCase()) ?? 0) + 1;
      seen.set(m.name.toLowerCase(), n);
      return {
        id: m.id, slot: m.slot, name: n > 1 ? `${m.name} (${n})` : m.name,
        ...(m.username ? { username: m.username } : {}),
        ...(m.claimedBy ? { claimedBy: m.claimedBy } : {}),
        ...(m.joinedAt ? { joinedAt: m.joinedAt } : {}),
      };
    });
    return { id: t.id, name: t.name, createdAt: t.createdAt, members, expenses, repayments, ...(t.owner ? { owner: t.owner } : {}) };
  });
}

/** Every step in one expense's life, oldest first. Empty for an expense that never existed. */
export function historyOf(drafts: Drafts, tripId: string, expenseId: string): Version[] {
  return drafts.get(tripId)?.history.get(expenseId) ?? [];
}

/** The step the expense stands at now: what an edit should say it started from. */
export function revisionOf(drafts: Drafts, tripId: string, expenseId: string): string | undefined {
  return [...historyOf(drafts, tripId, expenseId)].reverse().find((v) => v.applied)?.opId;
}
