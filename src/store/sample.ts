import type { Change } from '../domain/ops';

export const SAMPLE_ID = 'sample';
/** The sample person that stands in for whoever is looking at it. */
export const SAMPLE_YOU = 'nong';

/** Shown on the first visit so the board has something on it. It never syncs. */
export function sampleChanges(at: string): Change[] {
  const everyone = ['nong', 'kob', 'tom', 'fah'];
  const member = (id: string, name: string): Change => ({ type: 'member.add', member: { id, name } });
  const expense = (id: string, title: string, baht: number, paidBy: string, splitBetween = everyone): Change => ({
    type: 'expense.put',
    expense: { id, title, amount: baht * 100, paidBy, splitBetween, createdAt: at },
  });
  return [
    { type: 'trip.create', name: 'Chiang Mai (sample)', sample: true },
    member('nong', 'Nong'),
    member('kob', 'Kob'),
    member('tom', 'Tom'),
    member('fah', 'ฟ้า'),
    expense('e1', 'Van rental', 3600, 'nong'),
    expense('e2', 'Guesthouse, 2 nights', 4800, 'kob'),
    expense('e3', 'Khao soi lunch', 420, 'tom'),
    expense('e4', 'Night market snacks', 360, 'fah', ['tom', 'fah', 'nong']),
  ];
}
