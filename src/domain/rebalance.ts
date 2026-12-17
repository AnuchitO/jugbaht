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

/**
 * A value typed by hand. People not typed yet share what is left; anything
 * typed earlier is left alone, even if the sum then no longer matches.
 */
export function fill(values: Values, ids: string[], total: number, id: string, next: number, touched: string[]): Values {
  const out: Values = Object.fromEntries(ids.map((i) => [i, values[i] ?? 0]));
  out[id] = Math.max(0, next);
  const free = ids.filter((i) => i !== id && !touched.includes(i));
  const rest = total - sumOf(out, ids.filter((i) => !free.includes(i)));
  for (const [other, value] of splitShares(Math.max(0, rest), free)) out[other] = value;
  return out;
}

/**
 * The total changed (or someone was ticked). Typed values stay exactly as typed;
 * people not typed yet share what is left. The sum may then differ, and the form says so.
 */
export function refit(values: Values, ids: string[], total: number, touched: string[]): Values {
  const typed = ids.filter((id) => touched.includes(id));
  const free = ids.filter((id) => !touched.includes(id));
  const out: Values = Object.fromEntries(typed.map((id) => [id, values[id] ?? 0]));
  for (const [id, value] of splitShares(Math.max(0, total - sumOf(out, typed)), free)) out[id] = value;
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

/**
 * A slider moved one person to `next`. People who are locked never change; the rest share what is
 * left evenly. With nobody free to take the difference there is nowhere for the money to go, so
 * nothing moves (returns undefined) and the form can say why.
 */
export function slide(values: Values, ids: string[], total: number, id: string, next: number, locked: string[]): Values | undefined {
  const others = ids.filter((other) => other !== id);
  const fixed = others.filter((other) => locked.includes(other));
  const free = others.filter((other) => !locked.includes(other));
  if (!free.length) return undefined;
  const room = Math.max(0, total - sumOf(values, fixed));
  const mine = Math.min(room, Math.max(0, next));
  const out: Values = Object.fromEntries(ids.map((i) => [i, values[i] ?? 0]));
  out[id] = mine;
  for (const [other, value] of splitShares(room - mine, free)) out[other] = value;
  return out;
}

/**
 * Portions. Someone was moved to `next` portions. People already set by hand keep their
 * percentage of the bill, so their portions stretch with the total; everyone else keeps
 * their portions and simply ends up with a different percentage. With nobody free to take
 * the difference, only the one person changes.
 */
export function adjust(values: Values, ids: string[], id: string, next: number, locked: string[]): Values {
  const out: Values = Object.fromEntries(ids.map((i) => [i, values[i] ?? 0]));
  out[id] = next;
  const others = ids.filter((o) => o !== id);
  const held = others.filter((o) => locked.includes(o));
  const free = others.filter((o) => !locked.includes(o));
  const total = sumOf(values, ids);
  const freeSum = sumOf(values, free);
  if (!held.length || !freeSum || total <= 0) return out;
  const heldShare = sumOf(values, held) / total;
  if (heldShare >= 0.999) return out;
  const grown = (next + freeSum) / (1 - heldShare);
  for (const o of held) out[o] = Math.round(((values[o] ?? 0) / total) * grown);
  return out;
}

/** The portions that give `id` this share of the bill (percent, 0–100), keeping set people where they are. */
export function portionsFor(values: Values, ids: string[], id: string, percent: number, locked: string[]): number {
  const others = ids.filter((o) => o !== id);
  const held = others.filter((o) => locked.includes(o));
  const free = others.filter((o) => !locked.includes(o));
  const total = sumOf(values, ids);
  const freeSum = sumOf(values, free);
  let p = Math.min(percent, 99) / 100;
  if (!held.length || !freeSum || total <= 0) return Math.round((p / (1 - p)) * sumOf(values, others));
  const heldShare = sumOf(values, held) / total;
  p = Math.min(p, Math.max(0, 1 - heldShare - 0.02));
  return Math.round((p * freeSum) / (1 - heldShare - p));
}
