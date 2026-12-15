export const MAX_SATANG = 100_000_000_00;

/**
 * A typed number. Commas count only as thousands separators, so "12,50" is
 * refused rather than read as 1250.
 */
export function plainNumber(input: string): string | null {
  const text = input.replace(/[\s฿%]/g, '');
  if (text.includes(',') && !/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(text)) return null;
  return text.replace(/,/g, '');
}

/** "1,250.5" -> 125050. Returns null for anything that is not a positive amount. */
export function parseAmount(input: string): number | null {
  const text = plainNumber(input);
  if (text === null || !/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const satang = Math.round(Number(text) * 100);
  return satang > 0 && satang <= MAX_SATANG ? satang : null;
}

/** Why parseAmount refused this, in words. */
export function amountProblem(input: string): string {
  const text = plainNumber(input);
  if (text === null) return 'Use a dot for satang, for example 12.50.';
  if (Number(text) * 100 > MAX_SATANG) return `The most one amount can be is ${formatBaht(MAX_SATANG)}.`;
  return 'Enter an amount above 0, with up to 2 decimals.';
}

export function formatBaht(satang: number): string {
  const digits = satang % 100 === 0 ? 0 : 2;
  const text = (Math.abs(satang) / 100).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${satang < 0 ? '-' : ''}฿${text}`;
}
