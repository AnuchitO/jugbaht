import logoSvg from './promptpay-logo.svg?raw';

/**
 * The PromptPay logo in the middle of the QR, so people can see it is a Thai PromptPay code.
 * The same logo is used on screen and in the picture that is sent.
 */
export const PROMPTPAY_LOGO_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`;

/** The logo's width over its height (180 x 50). */
const ASPECT = 180 / 50;
/** Share of the code's width the logo takes. The QR's error correction (level H) covers it. */
const WIDTH_SHARE = 0.36;
/** White space around the logo, in modules, so it never touches the dark squares. */
const PAD = 1;

interface Box { x: number; y: number; w: number; h: number }

/** Where the white plate and the logo go on a code `n` modules wide, in modules. */
export function logoBox(n: number): { plate: Box; logo: Box } {
  const w = n * WIDTH_SHARE;
  const h = w / ASPECT;
  const logo = { x: (n - w) / 2, y: (n - h) / 2, w, h };
  return { logo, plate: { x: logo.x - PAD, y: logo.y - PAD, w: w + PAD * 2, h: h + PAD * 2 } };
}
