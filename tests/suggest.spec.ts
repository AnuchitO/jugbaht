import { describe, expect, it } from 'vitest';
import { suggestNames } from '../src/domain/suggest';

const at = (hour: number, minute = 0) => new Date(2026, 0, 15, hour, minute);

describe('suggestNames', () => {
  it.each([
    [at(8), ['Breakfast', 'Coffee', 'Taxi']],
    [at(10, 15), ['Tickets', 'Shopping', 'Taxi']],
    [at(12), ['Lunch', 'Taxi', 'Drinks']],
    [at(15), ['Coffee', 'Snacks', 'Tickets']],
    [at(19), ['Dinner', 'Taxi', 'Drinks']],
    [at(23), ['Drinks', 'Snacks', 'Taxi']],
    [at(2), ['Drinks', 'Snacks', 'Taxi']],
  ])('at %s offers %j', (time, names) => {
    expect(suggestNames(time, [])).toEqual(names);
  });

  it('puts the time of day first, then the latest other name from the trip', () => {
    expect(suggestNames(at(12), ['Van rental', 'Guesthouse'])).toEqual(['Lunch', 'Taxi', 'Drinks', 'Van rental']);
    expect(suggestNames(at(12), ['Lunch', 'Van rental'])).toEqual(['Lunch', 'Taxi', 'Drinks', 'Van rental']);
  });

  it('searches everything while typing, names that start with it first', () => {
    expect(suggestNames(at(19), ['Khao soi lunch'], 'lun')).toEqual(['Lunch', 'Khao soi lunch']);
    expect(suggestNames(at(8), [], 'gro')).toEqual(['Groceries']);
  });

  it('does not offer what is already typed in full', () => {
    expect(suggestNames(at(12), [], 'lunch')).toEqual([]);
  });
});
