import { describe, expect, it } from 'vitest';
import { refit } from '../src/domain/rebalance';

const ids = ['a', 'b', 'c'];

describe('changing the total', () => {
  it('never rescales what was typed', () => {
    expect(refit({ a: 30000, b: 0, c: 0 }, ids, 120000, ['a'])).toEqual({ a: 30000, b: 45000, c: 45000 });
    expect(refit({ a: 22000, b: 30556, c: 51333 }, ids, 2, ids)).toEqual({ a: 22000, b: 30556, c: 51333 });
  });
  it('starts even when nothing was typed', () => {
    expect(refit({}, ids, 100, [])).toEqual({ a: 34, b: 33, c: 33 });
  });
  it('gives untyped people nothing rather than a negative share', () => {
    expect(refit({ a: 900, b: 0, c: 0 }, ids, 500, ['a'])).toEqual({ a: 900, b: 0, c: 0 });
  });
});
