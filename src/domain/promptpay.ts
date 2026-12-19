/**
 * PromptPay QR (EMVCo merchant-presented, Thai mobile-number form). The payload is plain text,
 * so it is built on the phone: no account, no server.
 */

/** A Thai mobile or landline as 0XXXXXXXXX, from what people type (+66, spaces and dashes allowed). */
export function normalizePhone(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+66')) digits = `0${digits.slice(3)}`;
  else if (/^66\d{8,9}$/.test(digits)) digits = `0${digits.slice(2)}`;
  return /^0\d{8,9}$/.test(digits) ? digits : null;
}

/** A number as people read it: 081 234 5678, or 02 123 4567 for a Bangkok landline. Empty when it is not a number. */
export function formatPhone(input: string): string {
  const n = normalizePhone(input);
  if (!n) return '';
  return n.length === 9 ? `${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}` : `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}

/** CRC-16/CCITT-FALSE, the checksum every bank app checks before it accepts a code. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/**
 * The text inside the QR. With an amount it is a one-time code for that exact sum; without,
 * the payer types the amount in their bank app. `satang` is whole satang.
 */
export function promptPayPayload(phone: string, satang?: number): string {
  const number = normalizePhone(phone);
  if (!number) throw new Error('Not a phone number');
  const withAmount = satang !== undefined && satang > 0;
  const body = [
    field('00', '01'),
    field('01', withAmount ? '12' : '11'),
    field('29', field('00', 'A000000677010111') + field('01', `0066${number.slice(1)}`)),
    field('58', 'TH'),
    field('53', '764'),
    withAmount ? field('54', (satang / 100).toFixed(2)) : '',
    '6304',
  ].join('');
  return body + crc16(body);
}
