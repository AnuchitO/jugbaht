import type { Expense } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** A calendar day on this device, as 2026-12-17. */
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The day an expense belongs to: the one picked, else the day it was entered. */
export function dayOf(e: Pick<Expense, 'on' | 'createdAt'>): string {
  if (e.on && /^\d{4}-\d{2}-\d{2}$/.test(e.on)) return e.on;
  const d = new Date(e.createdAt);
  return Number.isNaN(+d) ? '' : localDay(d);
}

/** Whole days from `day` to today; negative for the future. */
export function daysAgo(day: string, now = new Date()): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.round((start(now) - new Date(y, m - 1, d).getTime()) / 86_400_000);
}
