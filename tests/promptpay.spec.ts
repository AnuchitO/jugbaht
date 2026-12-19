import { describe, expect, it } from 'vitest';
import { crc16, normalizePhone, promptPayPayload } from '../src/domain/promptpay';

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

describe('the PromptPay badge', () => {
  it('still decodes when the badge covers the middle of the code', async () => {
    const { default: jsQR } = await import('jsqr');
    const { qrMatrix } = await import('../src/pay/qr');
    const { LOGO_SHARE } = await import('../src/pay/logo');
    const payload = promptPayPayload('0812345678', 160833);
    const m = qrMatrix(payload);
    // Blank the modules under the badge, as the badge would, then draw the picture.
    const n = m.length;
    const side = Math.ceil(n * LOGO_SHARE);
    const from = Math.floor((n - side) / 2);
    const cover = m.map((row, r) => row.map((dark, c) => (r >= from && r < from + side && c >= from && c < from + side ? false : dark)));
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
  });

  it('is an SVG picture the screen and the sent card can both use', async () => {
    const { PROMPTPAY_LOGO_URL } = await import('../src/pay/logo');
    expect(PROMPTPAY_LOGO_URL.startsWith('data:image/svg+xml')).toBe(true);
  });
});
