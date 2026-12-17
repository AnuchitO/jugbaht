import { describe, expect, it } from 'vitest';
import { dayOf, daysAgo, localDay } from '../src/domain/day';

describe('days', () => {
  it('formats a local day', () => expect(localDay(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-07'));
  it('prefers the picked day', () => expect(dayOf({ on: '2026-12-01', createdAt: new Date(2026, 11, 17).toISOString() })).toBe('2026-12-01'));
  it('falls back to when it was entered', () => expect(dayOf({ createdAt: new Date(2026, 11, 17, 9).toISOString() })).toBe('2026-12-17'));
  it('ignores a malformed day and an empty date', () => {
    expect(dayOf({ on: 'yesterday', createdAt: '' })).toBe('');
  });
  it('counts days back, across a month', () => {
    const now = new Date(2026, 11, 2, 1);
    expect(daysAgo('2026-12-02', now)).toBe(0);
    expect(daysAgo('2026-11-30', now)).toBe(2);
    expect(daysAgo('2026-12-03', now)).toBe(-1);
  });
});
