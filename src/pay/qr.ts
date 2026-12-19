import qrcode from 'qrcode-generator';

/**
 * The dark squares of a QR code for this text, row by row. Level H (about 30% can be lost), so the
 * PromptPay badge in the middle does not stop the code from being read.
 */
export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, 'H');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

/** One SVG path for all the dark squares, so it stays sharp at any size. */
export function qrPath(matrix: boolean[][]): { size: number; d: string } {
  let d = '';
  matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) d += `M${c} ${r}h1v1h-1z`; }));
  return { size: matrix.length, d };
}
