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
  | { type: 'expense.put'; expense: Expense }
  | { type: 'expense.delete'; expenseId: string }
  | { type: 'expense.restore'; expenseId: string }
  | { type: 'repayment.add'; repayment: Repayment }
  | { type: 'repayment.remove'; repaymentId: string };

export type Op = Change & {
  /** Unique. Sending the same op twice must have no extra effect. */
  id: string;
  tripId: string;
  deviceId: string;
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
export interface Draft {
  id: string;
  name: string;
  createdAt: string;
  sample: boolean;
  deleted: boolean;
  members: Map<string, Deletable<Member>>;
  expenses: Map<string, Deletable<Expense>>;
  repayments: Map<string, Deletable<Repayment>>;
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

/** Why this change cannot be applied, or an empty string when it can. */
export function problem(drafts: Drafts, tripId: string, change: Change): string {
  const trip = drafts.get(tripId);
  if (change.type === 'trip.create') {
    return id(tripId) && text(change.name, NAME_LIMITS.trip) ? '' : 'A trip needs a name of up to 40 characters.';
  }
  if (!trip) return 'That trip does not exist.';

  switch (change.type) {
    case 'trip.rename':
      return text(change.name, NAME_LIMITS.trip) ? '' : 'A trip needs a name of up to 40 characters.';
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

function apply(drafts: Drafts, op: Op) {
  if (problem(drafts, op.tripId, op)) return;
  if (op.type === 'trip.create') {
    if (!drafts.has(op.tripId)) {
      drafts.set(op.tripId, {
        id: op.tripId, name: op.name.trim(), createdAt: op.at, sample: !!op.sample, deleted: false,
        members: new Map(), expenses: new Map(), repayments: new Map(),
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
    case 'expense.put': {
      // Editing something another device deleted does not bring it back.
      const old = trip.expenses.get(op.expense.id);
      if (!old?.deleted) {
        // Copy only the fields we know, so nothing else can ride in with an op.
        const { id, title, amount, paidBy, splitBetween, split, on, createdAt } = op.expense;
        trip.expenses.set(id, {
          id, title, amount, paidBy, splitBetween: [...splitBetween],
          ...(split ? { split: { mode: split.mode, values: { ...split.values } } } : {}),
          ...(on !== undefined ? { on } : {}),
          createdAt: old?.createdAt ?? createdAt, deleted: false,
        });
      }
      break;
    }
    case 'expense.delete': mark(trip.expenses, op.expenseId, true); break;
    case 'expense.restore': mark(trip.expenses, op.expenseId, false); break;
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
      return { id: m.id, slot: m.slot, name: n > 1 ? `${m.name} (${n})` : m.name, ...(m.username ? { username: m.username } : {}) };
    });
    return { id: t.id, name: t.name, createdAt: t.createdAt, members, expenses, repayments };
  });
}
