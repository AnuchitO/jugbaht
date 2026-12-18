export interface Member {
  id: string;
  name: string;
  /** The name this person goes by everywhere, shown next to the name they use on this trip. */
  username?: string;
  /** Order of joining, removed people included. Keeps each person's colour and figure fixed. */
  slot?: number;
  /** The device that said "this is me". Absent until someone takes the place, or after they let go of it. */
  claimedBy?: string;
  /** When someone first took this place. Kept if they later let go. */
  joinedAt?: string;
}

export type SplitMode = 'exact' | 'percent' | 'shares';

/**
 * An uneven split. Each value is a whole number meaning, by mode:
 * satang, hundredths of a percent, or hundredths of a share.
 */
export interface Split {
  mode: SplitMode;
  values: Record<string, number>;
}

/** All amounts are whole satang (1 baht = 100 satang), never floats. */
export interface Expense {
  id: string;
  title: string;
  amount: number;
  paidBy: string;
  splitBetween: string[];
  /** Absent means split equally. */
  split?: Split;
  /** The day it was spent, as 2026-12-17. Absent means the day it was entered. */
  on?: string;
  createdAt: string;
}

/** Money already handed over to settle up. */
export interface Repayment {
  id: string;
  from: string;
  to: string;
  amount: number;
  createdAt: string;
}

export interface Trip {
  id: string;
  name: string;
  members: Member[];
  expenses: Expense[];
  repayments: Repayment[];
  createdAt: string;
  /** The member who can delete the trip for everyone. Absent on trips from before owners existed: anyone may delete those. */
  owner?: string;
}

export interface Payment {
  from: string;
  to: string;
  amount: number;
}
