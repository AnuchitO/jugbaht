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

import { slide } from '../src/domain/rebalance';
describe('slide', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const even = { a: 11250, b: 11250, c: 11250, d: 11250 };
  it('moves only the people who are not locked, and keeps the total', () => {
    const out = slide(even, ids, 45000, 'a', 20000, ['b'])!;
    expect(out.b).toBe(11250);
    expect(out.a).toBe(20000);
    expect((out.c ?? 0) + (out.d ?? 0)).toBe(45000 - 20000 - 11250);
    expect(Object.values(out).reduce((s, v) => s + v, 0)).toBe(45000);
  });
  it('stops at what the locked people leave room for', () => {
    const out = slide(even, ids, 45000, 'a', 45000, ['b'])!;
    expect(out.a).toBe(45000 - 11250);
    expect(out.c).toBe(0);
    expect(out.d).toBe(0);
  });
  it('does nothing when everyone else is locked', () => {
    expect(slide(even, ids, 45000, 'a', 20000, ['b', 'c', 'd'])).toBeUndefined();
  });
});

import { adjust, portionsFor } from '../src/domain/rebalance';
describe('adjust portions', () => {
  const p = ['a', 'b', 'c', 'd'];
  const even4 = { a: 100, b: 100, c: 100, d: 100 };
  it('changes only the one person when nobody is set', () => {
    expect(adjust(even4, p, 'a', 300, [])).toEqual({ a: 300, b: 100, c: 100, d: 100 });
  });
  it('keeps people already set at the same percentage', () => {
    const out = adjust(even4, p, 'a', 300, ['b']);
    const total = Object.values(out).reduce((s, v) => s + v, 0);
    expect(out.b! / total).toBeCloseTo(0.25, 2);
    expect(out.c).toBe(100);
    expect(out.d).toBe(100);
  });
  it('just sets the person when everyone else is set', () => {
    expect(adjust(even4, p, 'a', 300, ['b', 'c', 'd'])).toEqual({ a: 300, b: 100, c: 100, d: 100 });
  });
  it('finds the portions for a chosen percentage', () => {
    const w = portionsFor(even4, p, 'a', 50, []);
    expect(w / (w + 300)).toBeCloseTo(0.5, 2);
    const held = portionsFor(even4, p, 'a', 50, ['b']);
    const kept = adjust(even4, p, 'a', held, ['b']);
    expect(kept.a! / Object.values(kept).reduce((s, v) => s + v, 0)).toBeCloseTo(0.5, 2);
  });
});
