import { describe, expect, it } from 'vitest';
import { fit, rebalance } from '../src/domain/rebalance';

const ids = ['a', 'b', 'c'];
const even = { a: 3000, b: 3000, c: 3000 };
const sum = (v: Record<string, number>) => Object.values(v).reduce((x, y) => x + y, 0);

describe('rebalance', () => {
  it('shares what is left among people not yet set', () => {
    expect(rebalance(even, ids, 9000, 'a', 5000, [])).toEqual({ a: 5000, b: 2000, c: 2000 });
  });

  it('leaves people already set alone', () => {
    expect(rebalance({ a: 5000, b: 2000, c: 2000 }, ids, 9000, 'b', 3000, ['a'])).toEqual({ a: 5000, b: 3000, c: 1000 });
  });

  it('takes from the person set longest ago when everyone else is set', () => {
    expect(rebalance(even, ids, 9000, 'c', 5000, ['a', 'b', 'c'])).toEqual({ a: 1000, b: 3000, c: 5000 });
    expect(rebalance(even, ids, 9000, 'c', 8000, ['a', 'b'])).toEqual({ a: 0, b: 1000, c: 8000 });
  });

  it('never goes below zero or above the total', () => {
    expect(rebalance(even, ids, 9000, 'a', 99999, [])).toEqual({ a: 9000, b: 0, c: 0 });
    expect(rebalance(even, ids, 9000, 'a', -5, [])).toEqual({ a: 0, b: 4500, c: 4500 });
  });

  it('gives a lone person everything', () => {
    expect(rebalance({ a: 100 }, ['a'], 100, 'a', 0, [])).toEqual({ a: 100 });
  });

  it('always adds up, whatever order people are dragged in', () => {
    let values: Record<string, number> = { a: 3334, b: 3333, c: 3333 };
    let touched: string[] = [];
    for (let i = 0; i < 500; i++) {
      const id = ids[(i * 7) % 3]!;
      values = rebalance(values, ids, 10000, id, (i * 3771) % 12000 - 500, touched);
      touched = [...touched.filter((t) => t !== id), id];
      expect(sum(values)).toBe(10000);
      expect(Math.min(...Object.values(values))).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('fit', () => {
  it('starts even', () => {
    expect(fit({}, ids, 100, [])).toEqual({ a: 34, b: 33, c: 33 });
  });

  it('keeps hand-set values when the total changes', () => {
    expect(fit({ a: 500, b: 250, c: 250 }, ids, 2000, ['a'])).toEqual({ a: 500, b: 750, c: 750 });
  });

  it('keeps proportions when everyone was set', () => {
    expect(fit({ a: 500, b: 300, c: 200 }, ids, 2000, ids)).toEqual({ a: 1000, b: 600, c: 400 });
  });
});
