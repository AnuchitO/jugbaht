import { formatBaht } from './money';
import { balances, expenseShares, settle } from './settle';
import type { Trip } from './types';

export interface Line {
  id: string;
  label: string;
  detail: string;
  /** What this line does to the person's balance, in satang. */
  change: number;
}

/**
 * Every expense and payment behind one person's balance. The changes add up to
 * it. `me` is who is reading, so "you" is only ever said to them.
 */
export function breakdown(trip: Trip, memberId: string, me?: string): Line[] {
  const nameOf = (id: string) => trip.members.find((m) => m.id === id)?.name ?? '?';
  const lines: Line[] = [];
  for (const e of trip.expenses) {
    const paid = e.paidBy === memberId ? e.amount : 0;
    const share = expenseShares(e).get(memberId) ?? 0;
    if (!paid && !share) continue;
    const weight = e.split && e.split.mode !== 'exact' && share ? e.split.values[memberId]! / 100 : 0;
    const why = !weight ? ''
      : e.split!.mode === 'percent' ? ` (${weight}%)`
      : ` (${weight} of ${Object.values(e.split!.values).reduce((a, b) => a + b, 0) / 100} shares)`;
    const detail = [
      paid ? `paid ${formatBaht(paid)}` : `${nameOf(e.paidBy)} paid ${formatBaht(e.amount)}`,
      share ? `own share ${formatBaht(share)}${why}` : 'not in the split',
    ].join(', ');
    lines.push({ id: e.id, label: e.title, detail, change: paid - share });
  }
  for (const r of trip.repayments) {
    if (r.from === memberId) lines.push({ id: r.id, label: `Paid ${nameOf(r.to)} back`, detail: '', change: r.amount });
    const to = memberId === me ? 'you' : nameOf(memberId);
    if (r.to === memberId) lines.push({ id: r.id, label: `${nameOf(r.from)} paid ${to} back`, detail: '', change: -r.amount });
  }
  return lines;
}

export const standing = (net: number) =>
  (net > 0 ? `gets ${formatBaht(net)}` : net < 0 ? `owes ${formatBaht(-net)}` : 'all square');

const signed = (value: number) => `${value > 0 ? '+' : ''}${formatBaht(value)}`;

function personText(trip: Trip, memberId: string, net: Map<string, number>) {
  const name = trip.members.find((m) => m.id === memberId)?.name ?? '?';
  const lines = breakdown(trip, memberId).map((l) =>
    `  ${l.label}: ${signed(l.change)}${l.detail ? ` (${l.detail})` : ''}`);
  return [`${name} ${standing(net.get(memberId) ?? 0)}`, ...lines].join('\n');
}

/**
 * A message for the group: who pays whom. Pass a person for just theirs, which
 * includes why; `details` adds why for everyone.
 */
export function summaryText(trip: Trip, memberId?: string, details = false): string {
  const net = balances(trip);
  const nameOf = (id: string) => trip.members.find((m) => m.id === id)?.name ?? '?';
  const payments = settle(net);
  const toPay = payments.filter((p) => !memberId || p.from === memberId || p.to === memberId)
    .map((p) => `${nameOf(p.from)} pays ${nameOf(p.to)} ${formatBaht(p.amount)}`);
  const total = trip.expenses.reduce((sum, e) => sum + e.amount, 0);
  const people = memberId ? [memberId] : details ? trip.members.map((m) => m.id) : [];
  return [
    `${trip.name} (total ${formatBaht(total)})`,
    toPay.length ? ['To settle up:', ...toPay].join('\n') : 'Nothing left to pay.',
    ...people.map((id) => personText(trip, id, net)),
  ].join('\n\n');
}
