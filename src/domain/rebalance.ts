/**
 * Keeps an uneven split adding up while one person is being adjusted.
 * `touched` lists people already set by hand, oldest first.
 */
import { splitShares, weighted } from './settle';

export type Values = Record<string, number>;

const sumOf = (values: Values, ids: string[]) => ids.reduce((sum, id) => sum + (values[id] ?? 0), 0);

/**
 * Give one person `next`. People not yet set by hand share what is left evenly.
 * If that is not enough, take from those set longest ago.
 */
export function rebalance(values: Values, ids: string[], total: number, id: string, next: number, touched: string[]): Values {
  const others = ids.filter((other) => other !== id);
  if (!others.length) return { [id]: total };
  const mine = Math.min(total, Math.max(0, next));
  const out: Values = Object.fromEntries(ids.map((i) => [i, values[i] ?? 0]));
  out[id] = mine;

  const set = touched.filter((t) => others.includes(t));
  const free = others.filter((other) => !set.includes(other));
  const rest = total - mine - sumOf(out, set);
  if (free.length && rest >= 0) {
    for (const [other, value] of splitShares(rest, free)) out[other] = value;
    return out;
  }

  for (const other of free) out[other] = 0;
  let diff = total - sumOf(out, ids);
  for (const other of [...set, ...free]) {
    if (!diff) break;
    const change = Math.max(-out[other]!, diff);
    out[other]! += change;
    diff -= change;
  }
  return out;
}

/** Make the values add up again after the total or the people change. */
export function fit(values: Values, ids: string[], total: number, touched: string[]): Values {
  if (!ids.length) return {};
  const set = ids.filter((id) => touched.includes(id));
  const free = ids.filter((id) => !set.includes(id));
  const rest = total - sumOf(values, set);
  if (free.length && rest >= 0) {
    return { ...Object.fromEntries(set.map((id) => [id, values[id]!])), ...Object.fromEntries(splitShares(rest, free)) };
  }
  if (sumOf(values, ids) === total) return Object.fromEntries(ids.map((id) => [id, values[id] ?? 0]));
  // Everyone was set by hand: keep their proportions.
  const weights = ids.map((id) => values[id] ?? 0);
  return Object.fromEntries(weights.some(Boolean) ? weighted(total, ids, weights) : splitShares(total, ids));
}
