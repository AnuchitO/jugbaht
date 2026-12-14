export const MAX_SATANG = 100_000_000_00;

/** "1,250.5" -> 125050. Returns null for anything that is not a positive amount. */
export function parseAmount(input: string): number | null {
  const text = input.replace(/[,\s฿]/g, '');
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const satang = Math.round(Number(text) * 100);
  return satang > 0 && satang <= MAX_SATANG ? satang : null;
}

export function formatBaht(satang: number): string {
  const digits = satang % 100 === 0 ? 0 : 2;
  const text = (Math.abs(satang) / 100).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${satang < 0 ? '-' : ''}฿${text}`;
}
