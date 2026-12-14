import { describe, expect, it } from 'vitest';
import { balances, expenseShares, settle, splitShares } from '../src/domain/settle';
import { formatBaht, MAX_SATANG, parseAmount } from '../src/domain/money';
import type { Trip } from '../src/domain/types';

const members = ['Nong', 'Kob', 'Tom'].map((name) => ({ id: name, name }));
const trip = (expenses: [string, number, string[]?][]): Pick<Trip, 'members' | 'expenses' | 'repayments'> => ({
  members,
  repayments: [],
  expenses: expenses.map(([paidBy, amount, split], i) => ({
    id: String(i), title: '', createdAt: '', paidBy, amount,
    splitBetween: split ?? members.map((m) => m.id),
  })),
});

describe('splitShares', () => {
  it('keeps every satang when the split is uneven', () => {
    expect([...splitShares(10000, ['a', 'b', 'c']).values()]).toEqual([3334, 3333, 3333]);
  });
});

describe('balances', () => {
  it('credits the payer and debits each sharer', () => {
    expect([...balances(trip([['Tom', 3000]])).values()]).toEqual([-1000, -1000, 2000]);
  });

  it('counts repayments', () => {
    const t = trip([['Tom', 3000]]);
    t.repayments.push({ id: 'r', from: 'Nong', to: 'Tom', amount: 1000, createdAt: '' });
    expect([...balances(t).values()]).toEqual([0, -1000, 1000]);
  });
});

describe('settle', () => {
  it('returns nothing when everyone paid the same', () => {
    expect(settle(balances(trip([['Nong', 300], ['Kob', 300], ['Tom', 300]])))).toEqual([]);
  });

  it('pays the largest creditor first', () => {
    expect(settle(new Map([['a', -3000], ['b', 1000], ['c', 2000]]))).toEqual([
      { from: 'a', to: 'c', amount: 2000 },
      { from: 'a', to: 'b', amount: 1000 },
    ]);
  });

  it('cancels a circle of debts down to the difference', () => {
    expect(settle(new Map([['a', 100], ['b', 0], ['c', 0], ['d', -100]]))).toEqual([
      { from: 'd', to: 'a', amount: 100 },
    ]);
  });

  it('terminates on thirds', () => {
    const net = balances(trip([['Nong', 10000], ['Kob', 5000]]));
    for (const p of settle(net)) {
      net.set(p.from, net.get(p.from)! + p.amount);
      net.set(p.to, net.get(p.to)! - p.amount);
    }
    expect([...net.values()]).toEqual([0, 0, 0]);
  });
});

describe('money', () => {
  it('parses baht into satang', () => {
    expect(parseAmount('1,250.5')).toBe(125050);
    expect(parseAmount('.5')).toBe(50);
    for (const bad of ['', '0', '-5', 'abc', '1.234', '1e3']) expect(parseAmount(bad)).toBeNull();
  });

  it('formats without needless decimals', () => {
    expect(formatBaht(125000)).toBe('฿1,250');
    expect(formatBaht(-3334)).toBe('-฿33.34');
  });
});

describe('uneven splits', () => {
  const shares = (amount: number, mode: 'exact' | 'percent' | 'shares', values: number[]) => {
    const ids = values.map((_, i) => `p${i}`);
    return [...expenseShares({ amount, splitBetween: ids, split: { mode, values: Object.fromEntries(ids.map((id, i) => [id, values[i]!])) } }).values()];
  };

  it('uses exact amounts as typed', () => {
    expect(shares(10000, 'exact', [7000, 3000])).toEqual([7000, 3000]);
  });

  it('splits by percent and keeps every satang', () => {
    expect(shares(10000, 'percent', [3333, 3333, 3334])).toEqual([3333, 3333, 3334]);
    expect(shares(101, 'percent', [5000, 5000])).toEqual([51, 50]);
  });

  it('splits by shares, handing leftovers to the most rounded down', () => {
    expect(shares(10000, 'shares', [200, 100])).toEqual([6667, 3333]);
    expect(shares(10001, 'shares', [100, 300])).toEqual([2500, 7501]);
  });

  it('stays exact at the largest amount and weight', () => {
    const out = shares(MAX_SATANG, 'shares', [100_000, 99_999, 1]);
    expect(out.reduce((a, b) => a + b)).toBe(MAX_SATANG);
  });
});
