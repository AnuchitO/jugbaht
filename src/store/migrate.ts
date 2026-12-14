import type { Change } from '../domain/ops';
import type { Trip } from '../domain/types';

/** Trips saved by the earlier localStorage version, rewritten as ops. */
export function changesFromV1(raw: string | null): { tripId: string; change: Change }[] | null {
  if (raw === null) return null;
  try {
    const { trips } = JSON.parse(raw) as { trips: Trip[] };
    return trips.flatMap((t) => {
      const changes: Change[] = [
        { type: 'trip.create', name: t.name, sample: t.id === 'sample' },
        ...t.members.map((member): Change => ({ type: 'member.add', member })),
        ...t.expenses.map((expense): Change => ({ type: 'expense.put', expense })),
        ...t.repayments.map((repayment): Change => ({ type: 'repayment.add', repayment })),
      ];
      return changes.map((change) => ({ tripId: t.id, change }));
    });
  } catch {
    return null;
  }
}
