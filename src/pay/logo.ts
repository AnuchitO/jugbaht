import promptPaySvg from './promptpay-logo.svg?raw';
import thaiQrSvg from './thaiqr-logo.svg?raw';

/**
 * The marks of a Thai QR Payment card, laid out the way Thai banks show a PromptPay code:
 * a navy band with the Thai QR Payment logo, the PromptPay logo, then the code with the
 * Thai QR icon in its middle. The marks belong to the Bank of Thailand, the Thai Bankers'
 * Association and National ITMX; follow the Thai QR Payment brand guidelines when changing them.
 */
const url = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
/** The same artwork with a different crop. */
const crop = (svg: string, viewBox: string) => svg.replace(/<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">`);

/** Navy of the Thai QR Payment band. */
export const THAI_QR_NAVY = '#00427A';
/** "THAI QR PAYMENT" in white on navy, 913 x 376. */
export const THAI_QR_HEADER_URL = url(crop(thaiQrSvg, '0 0 913 376'));
export const THAI_QR_HEADER_ASPECT = 913 / 376;
/**
 * The Thai QR icon alone, for the middle of the code: square, rounded, the mark centred with the
 * same space on every side. The mark spans x 75-371, y 75-302 in the logo; its "THAI QR PAYMENT"
 * lettering (paths starting at x 390 and beyond) is left out.
 */
const ICON_SIZE = 368;
const ICON_X = (75 + 371) / 2 - ICON_SIZE / 2;
const ICON_Y = (75 + 302) / 2 - ICON_SIZE / 2;
function iconOnly(svg: string): string {
  const shapes = (svg.match(/<path\b[^>]*\/>/g) ?? []).filter((path) => {
    const x = Number(/\bd="M\s*(-?[\d.]+)/.exec(path)?.[1] ?? 0);
    return x < 390;
  });
  const box = `x="${ICON_X}" y="${ICON_Y}" width="${ICON_SIZE}" height="${ICON_SIZE}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ICON_X} ${ICON_Y} ${ICON_SIZE} ${ICON_SIZE}">`
    + `<defs><clipPath id="round"><rect ${box} rx="64"/></clipPath></defs>`
    + `<g clip-path="url(#round)"><rect ${box} fill="${THAI_QR_NAVY}"/>${shapes.join('')}</g></svg>`;
}
export const THAI_QR_ICON_URL = url(iconOnly(thaiQrSvg));
/** "พร้อมเพย์ PromptPay", 180 x 50. */
export const PROMPTPAY_LOGO_URL = url(promptPaySvg);
export const PROMPTPAY_LOGO_ASPECT = 180 / 50;

/** Share of the code's width the icon takes. The QR's error correction (level H) covers it. */
const ICON_SHARE = 0.16;
/** White space around the icon, in modules, so it never touches the dark squares. */
const PAD = 0.6;

interface Box { x: number; y: number; w: number; h: number }

/** Where the white plate and the icon go on a code `n` modules wide, in modules. */
export function logoBox(n: number): { plate: Box; logo: Box } {
  const s = n * ICON_SHARE;
  const logo = { x: (n - s) / 2, y: (n - s) / 2, w: s, h: s };
  return { logo, plate: { x: logo.x - PAD, y: logo.y - PAD, w: s + PAD * 2, h: s + PAD * 2 } };
}
