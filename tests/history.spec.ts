import { describe, expect, it } from 'vitest';
import { changesBetween, dayText, partText } from '../src/domain/history';
import type { Expense } from '../src/domain/types';

const name = (id: string) => ({ a: 'Ann', b: 'Bo' })[id] ?? '?';
const e = (extra: Partial<Expense> = {}): Expense =>
  ({ id: 'e', title: 'Dinner', amount: 100000, paidBy: 'a', splitBetween: ['a', 'b'], createdAt: '2026-12-17T10:00:00.000Z', ...extra });

describe('saying what changed', () => {
  it('names a day, or says it was the day it was entered', () => {
    expect(dayText(undefined)).toBe('the day it was entered');
    expect(dayText('2026-12-16')).toMatch(/16/);
  });
  it('reports the amount when it changed, the split when only that did', () => {
    const [amount] = changesBetween(e(), e({ amount: 120000 }), ['money'], name);
    expect([amount!.label, amount!.from, amount!.to]).toEqual(['Amount', '฿1,000', '฿1,200']);
    const [split] = changesBetween(e(), e({ splitBetween: ['a'] }), ['money'], name);
    expect(split!.label).toBe('Split');
  });
  it('says who paid by name', () => {
    expect(changesBetween(e(), e({ paidBy: 'b' }), ['paidBy'], name)[0]).toMatchObject({ from: 'Ann', to: 'Bo' });
  });
  it('has nothing to compare for a first version', () => {
    expect(changesBetween(undefined, e(), ['title'], name)).toEqual([]);
  });
  it('shows one part as a short phrase', () => {
    expect(partText(e({ title: 'Seafood' }), 'title', name)).toBe('Seafood');
    expect(partText(e({ split: { mode: 'exact', values: { a: 1, b: 2 } } }), 'money', name)).toContain('uneven');
  });
});
