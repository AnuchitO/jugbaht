import type { Expense, Payment, Trip } from './types';

/**
 * Split satang in proportion to the weights. Leftover satang go one each to
 * whoever was rounded down the most, then to the first people listed.
 */
export function weighted(amount: number, ids: string[], weights: number[]): Map<string, number> {
  const total = weights.reduce((sum, w) => sum + w, 0);
  const parts = ids.map((id, i) => {
    const exact = amount * weights[i]!;
    return { id, i, value: Math.floor(exact / total), rest: exact % total };
  });
  let left = amount - parts.reduce((sum, p) => sum + p.value, 0);
  for (const p of [...parts].sort((a, b) => b.rest - a.rest || a.i - b.i)) {
    if (left-- <= 0) break;
    p.value += 1;
  }
  return new Map(parts.map((p) => [p.id, p.value]));
}

export const splitShares = (amount: number, ids: string[]) => weighted(amount, ids, ids.map(() => 1));

/** What each person's share of an expense comes to, in satang. */
export function expenseShares({ amount, splitBetween, split }: Pick<Expense, 'amount' | 'splitBetween' | 'split'>) {
  if (!split) return splitShares(amount, splitBetween);
  const values = splitBetween.map((id) => split.values[id] ?? 0);
  return split.mode === 'exact'
    ? new Map(splitBetween.map((id, i) => [id, values[i]!]))
    : weighted(amount, splitBetween, values);
}

/** Net position per member: positive is owed money, negative owes money. */
export function balances(trip: Pick<Trip, 'members' | 'expenses' | 'repayments'>): Map<string, number> {
  const net = new Map(trip.members.map((m) => [m.id, 0]));
  const add = (id: string, value: number) => net.set(id, (net.get(id) ?? 0) + value);

  for (const expense of trip.expenses) {
    add(expense.paidBy, expense.amount);
    for (const [id, share] of expenseShares(expense)) add(id, -share);
  }
  for (const repayment of trip.repayments) {
    add(repayment.from, repayment.amount);
    add(repayment.to, -repayment.amount);
  }
  return net;
}

/**
 * Greedy minimum cash flow: the biggest debtor pays the biggest creditor until
 * everyone is square. At most (people - 1) payments. Ties go to the person listed first.
 */
export function settle(net: Map<string, number>): Payment[] {
  const left = new Map(net);
  const payments: Payment[] = [];

  for (;;) {
    let creditor = '';
    let debtor = '';
    let most = 0;
    let least = 0;
    for (const [id, value] of left) {
      if (value > most) [creditor, most] = [id, value];
      if (value < least) [debtor, least] = [id, value];
    }
    if (!creditor || !debtor) return payments;

    const amount = Math.min(most, -least);
    left.set(creditor, most - amount);
    left.set(debtor, least + amount);
    payments.push({ from: debtor, to: creditor, amount });
  }
}
