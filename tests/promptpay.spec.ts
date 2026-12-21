import { describe, expect, it } from 'vitest';
import { crc16, formatPhone, normalizePhone, promptPayPayload } from '../src/domain/promptpay';

describe('crc16', () => {
  it('matches the published check value', () => expect(crc16('123456789')).toBe('29B1'));
});

describe('normalizePhone', () => {
  it('reads the ways people write a Thai number', () => {
    expect(normalizePhone('081-234-5678')).toBe('0812345678');
    expect(normalizePhone('+66 81 234 5678')).toBe('0812345678');
    expect(normalizePhone('66812345678')).toBe('0812345678');
  });
  it('refuses anything else', () => {
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('')).toBeNull();
  });
});

describe('formatPhone', () => {
  it('groups a mobile number the way people read it', () => expect(formatPhone('+66812345678')).toBe('081 234 5678'));
  it('groups a Bangkok landline', () => expect(formatPhone('021234567')).toBe('02 123 4567'));
  it('is empty for anything else', () => expect(formatPhone('123')).toBe(''));
});

describe('promptPayPayload', () => {
  const checksumHolds = (p: string) => crc16(p.slice(0, -4)) === p.slice(-4);

  it('carries the number the bank app expects', () => {
    const p = promptPayPayload('0812345678');
    expect(p.startsWith('00020101021129370016A000000677010111011300668123456785802TH5303764')).toBe(true);
    expect(checksumHolds(p)).toBe(true);
  });
  it('is a one-time code when it has an amount, with the amount in baht', () => {
    const p = promptPayPayload('0812345678', 160833);
    expect(p).toContain('010212');
    expect(p).toContain('54071608.33');
    expect(checksumHolds(p)).toBe(true);
  });
  it('is a reusable code without one', () => {
    const p = promptPayPayload('0812345678');
    expect(p).toContain('010211');
    expect(p).not.toContain('5408');
  });
  it('refuses a bad number', () => expect(() => promptPayPayload('123')).toThrow());
});

describe('the QR picture', () => {
  it('decodes back to exactly the payload', async () => {
    const { default: jsQR } = await import('jsqr');
    const { qrMatrix } = await import('../src/pay/qr');
    for (const payload of [promptPayPayload('0812345678'), promptPayPayload('0898765432', 127550)]) {
      const m = qrMatrix(payload);
      const scale = 6;
      const quiet = 4;
      const size = (m.length + quiet * 2) * scale;
      const data = new Uint8ClampedArray(size * size * 4).fill(255);
      m.forEach((row, r) => row.forEach((dark, c) => {
        if (!dark) return;
        for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
          const i = (((r + quiet) * scale + y) * size + (c + quiet) * scale + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }));
      expect(jsQR(data, size, size)?.data).toBe(payload);
    }
  });
});

describe('the PromptPay logo', () => {
  it('leaves the code readable with the logo over its middle', async () => {
    const { default: jsQR } = await import('jsqr');
    const { qrMatrix } = await import('../src/pay/qr');
    const { logoBox } = await import('../src/pay/logo');
    const payloads = [promptPayPayload('0812345678'), promptPayPayload('0812345678', 160833), promptPayPayload('0898765432', 99999999)];
    for (const payload of payloads) {
      const m = qrMatrix(payload);
      const n = m.length;
      // Blank every module the white plate touches, as the logo would.
      const { plate } = logoBox(n);
      const hidden = (v: number, from: number, size: number) => v + 1 > from && v < from + size;
      const cover = m.map((row, r) => row.map((dark, c) => dark && !(hidden(r, plate.y, plate.h) && hidden(c, plate.x, plate.w))));
      const scale = 6;
      const quiet = 4;
      const size = (n + quiet * 2) * scale;
      const data = new Uint8ClampedArray(size * size * 4).fill(255);
      cover.forEach((row, r) => row.forEach((dark, c) => {
        if (!dark) return;
        for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
          const i = (((r + quiet) * scale + y) * size + (c + quiet) * scale + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }));
      expect(jsQR(data, size, size)?.data).toBe(payload);
    }
  });

  it('stays clear of the corner squares and the timing lines', async () => {
    const { logoBox } = await import('../src/pay/logo');
    for (const n of [25, 41, 57, 77]) {
      const { plate } = logoBox(n);
      // Finder squares fill the first and last 8 rows; the timing lines are row and column 6.
      expect(plate.y).toBeGreaterThan(8);
      expect(plate.y + plate.h).toBeLessThan(n - 8);
      expect(plate.x).toBeGreaterThan(6);
    }
  });
});
