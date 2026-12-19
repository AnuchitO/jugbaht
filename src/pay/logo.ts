/**
 * The badge in the middle of a PromptPay QR, so people can see it is a Thai PromptPay code.
 * It is one SVG, used both on screen and in the picture that is sent.
 *
 * To use the official PromptPay artwork instead, replace `BADGE` with that SVG (keep the
 * 100 x 100 viewBox and a white background, the code behind it must stay readable).
 */
const BADGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect x="2" y="2" width="96" height="96" rx="18" fill="#ffffff"/>
<rect x="6" y="6" width="88" height="88" rx="14" fill="#0a4ea3"/>
<text x="50" y="44" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="700" fill="#ffffff">PromptPay</text>
<text x="50" y="68" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#ffd34d">THAI QR</text>
</svg>`;

/** The badge as an image address, usable by an <image> element or by drawImage. */
export const PROMPTPAY_LOGO_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(BADGE)}`;

/** Share of the code's width the badge covers. Kept small; the QR's error correction covers it. */
export const LOGO_SHARE = 0.22;
