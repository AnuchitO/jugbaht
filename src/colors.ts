export const COLORS = ['#2a9d8f', '#7c63d0', '#e8834d', '#d9577a', '#2f86ce', '#8c9a3c', '#d64541', '#e0a92e',
  '#1fb5c9', '#5fb85a', '#b455c9', '#a8704a', '#5b6bd6', '#f08fa8', '#c9b458', '#8a97a3'];
export const colorAt = (index: number) => COLORS[index % COLORS.length]!;

/** Black or white, whichever reads better on this colour: white on the yellow and orange fell to about 2:1. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.059 ? '#ffffff' : '#1b1712';
}
