import type { Change } from '../domain/ops';
import type { Trip } from '../domain/types';

/** Early trips sometimes saved no time at all; the oldest possible one keeps them first in order. */
const when = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : new Date(0).toISOString());

/** Trips saved by the earlier localStorage version, rewritten as ops. */
export function changesFromV1(raw: string | null): { tripId: string; change: Change }[] | null {
  if (raw === null) return null;
  try {
    const { trips } = JSON.parse(raw) as { trips: Trip[] };
    return trips.flatMap((t) => {
      const changes: Change[] = [
        { type: 'trip.create', name: t.name, sample: t.id === 'sample' },
        ...t.members.map((member): Change => ({ type: 'member.add', member })),
        ...t.expenses.map((expense): Change => ({ type: 'expense.put', expense: { ...expense, createdAt: when(expense.createdAt) } })),
        ...t.repayments.map((repayment): Change => ({ type: 'repayment.add', repayment: { ...repayment, createdAt: when(repayment.createdAt) } })),
      ];
      return changes.map((change) => ({ tripId: t.id, change }));
    });
  } catch {
    return null;
  }
}
