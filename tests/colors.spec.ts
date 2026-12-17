import { describe, expect, it } from 'vitest';
import { COLORS, inkOn } from '../src/colors';

function lum(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

describe('inkOn', () => {
  it('gives every avatar colour a letter colour that is readable on it', () => {
    for (const c of COLORS) expect(ratio(c, inkOn(c)), c).toBeGreaterThanOrEqual(3);
  });
  it('uses dark ink on the light yellow and white on the violet', () => {
    expect(inkOn('#e0a92e')).not.toBe('#ffffff');
    expect(inkOn('#7c63d0')).toBe('#ffffff');
  });
});
