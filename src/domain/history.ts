/** Plain-words descriptions of how an expense changed, for the history list and the notices. */
import { formatBaht } from './money';
import type { Field, Version } from './ops';
import type { Expense } from './types';

export interface Change { field: Field; label: string; from: string; to: string }

const FIELD_LABEL: Record<Field, string> = { title: 'Title', date: 'Date', paidBy: 'Paid by', money: 'Amount and split' };
export const fieldLabel = (field: Field) => FIELD_LABEL[field];

function splitText(e: Expense, nameOf: (id: string) => string) {
  if (e.split) return `${e.splitBetween.map(nameOf).join(', ')}, uneven`;
  return e.splitBetween.length ? `${e.splitBetween.map(nameOf).join(', ')}, evenly` : 'nobody';
}

/** What each changed part was and became. For a first version there is nothing to compare, so no changes. */
export function changesBetween(from: Expense | undefined, to: Expense, fields: Field[], nameOf: (id: string) => string): Change[] {
  if (!from) return [];
  return fields.map((field): Change => {
    switch (field) {
      case 'title': return { field, label: FIELD_LABEL.title, from: from.title, to: to.title };
      case 'date': return { field, label: FIELD_LABEL.date, from: from.on ?? '', to: to.on ?? '' };
      case 'paidBy': return { field, label: FIELD_LABEL.paidBy, from: nameOf(from.paidBy), to: nameOf(to.paidBy) };
      case 'money': {
        const sameAmount = from.amount === to.amount;
        return {
          field, label: sameAmount ? 'Split' : 'Amount',
          from: sameAmount ? splitText(from, nameOf) : formatBaht(from.amount),
          to: sameAmount ? splitText(to, nameOf) : formatBaht(to.amount),
        };
      }
    }
  });
}

/** The step before this one that actually applied, for comparing. */
export function previousOf(steps: Version[], step: Version): Version | undefined {
  const at = steps.indexOf(step);
  return [...steps.slice(0, Math.max(0, at))].reverse().find((v) => v.applied);
}
