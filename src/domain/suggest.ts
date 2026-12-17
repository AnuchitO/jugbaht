/** What people on a trip usually pay for, by when the day's part starts. */
const DAY: { from: number; names: string[] }[] = [
  { from: 5, names: ['Breakfast', 'Coffee', 'Taxi'] },
  { from: 10, names: ['Tickets', 'Shopping', 'Taxi'] },
  { from: 11.5, names: ['Lunch', 'Taxi', 'Drinks'] },
  { from: 14, names: ['Coffee', 'Snacks', 'Tickets'] },
  { from: 17, names: ['Dinner', 'Taxi', 'Drinks'] },
  { from: 21, names: ['Drinks', 'Snacks', 'Taxi'] },
];
/** Never offered unasked, but found as soon as someone starts typing them. */
const OTHERS = ['Groceries', 'Hotel', 'Fuel', 'Parking'];

export function forTime(at: Date): string[] {
  const hour = at.getHours() + at.getMinutes() / 60;
  // Before 5 in the morning it is still last night.
  return (DAY.filter((part) => hour >= part.from).at(-1) ?? DAY.at(-1)!).names;
}

/**
 * A few names for a new expense. With nothing typed: what fits the time of day,
 * then the trip's latest other name. While typing: whatever matches.
 * `past` is this trip's expense names, newest first.
 */
export function suggestNames(at: Date, past: string[], typed = '', max = 4): string[] {
  const now = forTime(at);
  const query = typed.trim().toLowerCase();
  if (!query) return [...new Set([...now, ...past])].slice(0, max);
  const all = [...new Set([...now, ...past, ...DAY.flatMap((part) => part.names), ...OTHERS])];
  return all
    .filter((name) => name.toLowerCase().includes(query) && name.toLowerCase() !== query)
    .sort((a, b) => Number(b.toLowerCase().startsWith(query)) - Number(a.toLowerCase().startsWith(query)))
    .slice(0, max);
}
