import { describe, expect, it } from 'vitest';
import { historyOf, replay, revisionOf, toTrips, type Change, type Op } from '../src/domain/ops';

const at = (n: number) => new Date(Date.UTC(2026, 11, 17, 10, n)).toISOString();
let n = 0;
const op = (change: Change, device = 'A', by?: string): Op =>
  ({ ...change, id: `o${++n}`, tripId: 't', deviceId: device, ...(by ? { by } : {}), clock: n, at: at(n) });
const base = () => [
  op({ type: 'trip.create', name: 'Trip' }),
  op({ type: 'member.add', member: { id: 'a', name: 'Ann' } }),
  op({ type: 'member.add', member: { id: 'b', name: 'Bo' } }),
  op({ type: 'member.add', member: { id: 'c', name: 'Cy' } }),
];
const dinner = { id: 'e', title: 'Dinner', amount: 1000, paidBy: 'a', splitBetween: ['a', 'b'], createdAt: at(0) };
const put = (e: object, baseId?: string, device = 'A', by?: string) =>
  op({ type: 'expense.put', expense: { ...dinner, ...e } as never, ...(baseId ? { base: baseId } : {}) }, device, by);
const only = (ops: Op[]) => toTrips(replay(ops))[0]!.expenses[0]!;

describe('two edits to one expense', () => {
  it('keeps both when they change different parts', () => {
    const start = [...base(), put({})];
    const first = start.at(-1)!;
    const amount = put({ amount: 1200 }, first.id, 'A');
    const title = put({ title: 'Seafood dinner' }, first.id, 'B');
    const e = only([...start, amount, title]);
    expect([e.title, e.amount]).toEqual(['Seafood dinner', 1200]);
  });

  it('gives the same result whichever edit the server numbers first', () => {
    const start = [...base(), put({})];
    const first = start.at(-1)!;
    const amount = put({ amount: 1200 }, first.id, 'A');
    const title = put({ title: 'Seafood dinner' }, first.id, 'B');
    expect(only([...start, title, amount])).toEqual(only([...start, amount, title]));
  });

  it('lets the later edit win a part both changed, and remembers what it replaced', () => {
    const start = [...base(), put({})];
    const first = start.at(-1)!;
    const mine = put({ title: 'Lunch' }, first.id, 'A', 'a');
    const theirs = put({ title: 'Seafood' }, first.id, 'B', 'b');
    const ops = [...start, mine, theirs];
    expect(only(ops).title).toBe('Seafood');
    const last = historyOf(replay(ops), 't', 'e').at(-1)!;
    expect(last.replaced).toEqual([{ field: 'title', opId: mine.id }]);
  });

  it('keeps amount and split together, so the total always matches', () => {
    const start = [...base(), put({})];
    const first = start.at(-1)!;
    const bigger = put({ amount: 1200 }, first.id, 'A'); // even split, now 1200
    const uneven = put({ split: { mode: 'exact', values: { a: 300, b: 700 } } }, first.id, 'B'); // exact for 1000
    const e = only([...start, bigger, uneven]);
    expect(e.split ? Object.values(e.split.values).reduce((x, y) => x + y, 0) : e.amount).toBe(e.amount);
  });

  it('treats an edit that names no starting version as the latest word', () => {
    const start = [...base(), put({})];
    const e = only([...start, put({ amount: 1200 }), put({ title: 'X' })]);
    expect([e.title, e.amount]).toEqual(['X', 1000]);
  });

  it('is the same however many times the same ops are replayed', () => {
    const start = [...base(), put({})];
    const first = start.at(-1)!;
    const ops = [...start, put({ amount: 1200 }, first.id), put({ title: 'Y' }, first.id, 'B')];
    expect(only(ops)).toEqual(only([...ops, ...ops]));
  });

  it('keeps an edit to a deleted expense in its history, not applied', () => {
    const start = [...base(), put({})];
    const first = start.at(-1)!;
    const ops = [...start, op({ type: 'expense.delete', expenseId: 'e' }, 'B'), put({ amount: 5000 }, first.id, 'A')];
    expect(toTrips(replay(ops))[0]!.expenses).toHaveLength(0);
    const steps = historyOf(replay(ops), 't', 'e');
    expect(steps.map((s) => [s.kind, s.applied])).toEqual([['added', true], ['deleted', true], ['edited', false]]);
  });

  it('says which step an edit should start from', () => {
    const start = [...base(), put({})];
    expect(revisionOf(replay(start), 't', 'e')).toBe(start.at(-1)!.id);
  });

  it('records who made each step', () => {
    const start = [...base(), put({}, undefined, 'A', 'a')];
    const steps = historyOf(replay([...start, put({ title: 'Z' }, start.at(-1)!.id, 'B', 'b')]), 't', 'e');
    expect(steps.map((s) => s.by)).toEqual(['a', 'b']);
    expect(steps[1]!.changed).toEqual(['title']);
  });
});
