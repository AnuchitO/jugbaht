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

/** Every expense and payment behind one person's balance. The changes add up to it. */
export function breakdown(trip: Trip, memberId: string): Line[] {
  const nameOf = (id: string) => trip.members.find((m) => m.id === id)?.name ?? '?';
  const lines: Line[] = [];
  for (const e of trip.expenses) {
    const paid = e.paidBy === memberId ? e.amount : 0;
    const share = expenseShares(e).get(memberId) ?? 0;
    if (!paid && !share) continue;
    const detail = [
      paid ? `paid ${formatBaht(paid)}` : `${nameOf(e.paidBy)} paid ${formatBaht(e.amount)}`,
      share ? `own share ${formatBaht(share)}` : 'not in the split',
    ].join(', ');
    lines.push({ id: e.id, label: e.title, detail, change: paid - share });
  }
  for (const r of trip.repayments) {
    if (r.from === memberId) lines.push({ id: r.id, label: `Paid ${nameOf(r.to)} back`, detail: '', change: r.amount });
    if (r.to === memberId) lines.push({ id: r.id, label: `${nameOf(r.from)} paid you back`, detail: '', change: -r.amount });
  }
  return lines;
}

export const standing = (net: number) =>
  (net > 0 ? `gets ${formatBaht(net)}` : net < 0 ? `owes ${formatBaht(-net)}` : 'all square');

const signed = (value: number) => `${value > 0 ? '+' : ''}${formatBaht(value)}`;

function personText(trip: Trip, memberId: string, net: Map<string, number>) {
  const name = trip.members.find((m) => m.id === memberId)?.name ?? '?';
  const lines = breakdown(trip, memberId).map((l) =>
    // "you" reads wrong in a message to the whole group.
    `  ${l.label.replace(' paid you back', ` paid ${name} back`)}: ${signed(l.change)}${l.detail ? ` (${l.detail})` : ''}`);
  return [`${name} ${standing(net.get(memberId) ?? 0)}`, ...lines].join('\n');
}

/** A message for the group: who pays whom, then why. Pass a person for just theirs. */
export function summaryText(trip: Trip, memberId?: string): string {
  const net = balances(trip);
  const nameOf = (id: string) => trip.members.find((m) => m.id === id)?.name ?? '?';
  const payments = settle(net);
  const toPay = payments.filter((p) => !memberId || p.from === memberId || p.to === memberId)
    .map((p) => `${nameOf(p.from)} pays ${nameOf(p.to)} ${formatBaht(p.amount)}`);
  const total = trip.expenses.reduce((sum, e) => sum + e.amount, 0);
  const people = memberId ? [memberId] : trip.members.map((m) => m.id);
  return [
    `${trip.name} (total ${formatBaht(total)})`,
    toPay.length ? ['To settle up:', ...toPay].join('\n') : 'Nothing left to pay.',
    ...people.map((id) => personText(trip, id, net)),
  ].join('\n\n');
}
