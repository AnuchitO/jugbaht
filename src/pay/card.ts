import { qrMatrix } from './qr';
import { logoBox, PROMPTPAY_LOGO_URL } from './logo';

export interface CardInput {
  /** "Tom pays Nong" or "Who owes Nong". */
  heading: string;
  /** The trip, small, under the heading. */
  trip: string;
  /** Big text: the amount. Left out for a group card. */
  amount?: string;
  /** Lines for a group card: name and amount. */
  rows?: { name: string; amount: string }[];
  /** QR text (PromptPay payload), or the receiver's own QR picture as a data URL. */
  payload?: string;
  image?: string;
  /** Small text under the code. */
  note?: string;
}

const W = 720;
const PAD = 48;
const QR = 480;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed'));
    img.src = src;
  });
}

/** A picture to send in any chat: who pays whom, how much, and the code to scan. */
export async function payCard(input: CardInput): Promise<Blob> {
  const rows = input.rows ?? [];
  const height = PAD + 44 + 36 + (input.amount ? 110 : rows.length * 46 + 10) + QR + 60 + (input.note ? 50 : 0) + PAD;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, height);
  g.fillStyle = '#1b1712';
  g.textBaseline = 'top';
  const font = (px: number, weight = 700) => { g.font = `${weight} ${px}px system-ui, "Noto Sans Thai", sans-serif`; };
  /** Shrinks the text until it fits the card. */
  const fit = (text: string, px: number, weight: number, max: number) => {
    let size = px;
    do { font(size, weight); size -= 2; } while (g.measureText(text).width > max && size > 14);
  };

  let y = PAD;
  g.textAlign = 'center';
  fit(input.heading, 40, 800, W - PAD * 2);
  g.fillText(input.heading, W / 2, y);
  y += 54;
  fit(input.trip, 26, 500, W - PAD * 2);
  g.fillStyle = '#6b6258';
  g.fillText(input.trip, W / 2, y);
  y += 46;
  g.fillStyle = '#1b1712';

  if (input.amount) {
    font(84, 800);
    g.fillText(input.amount, W / 2, y);
    y += 110;
  } else {
    for (const r of rows) {
      fit(r.name, 30, 600, 360);
      g.textAlign = 'left';
      g.fillText(r.name, PAD, y);
      font(30, 800);
      g.textAlign = 'right';
      g.fillText(r.amount, W - PAD, y);
      y += 46;
    }
    g.textAlign = 'center';
    y += 10;
  }

  const x = (W - QR) / 2;
  if (input.image) {
    const img = await loadImage(input.image);
    const scale = Math.min(QR / img.width, QR / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    g.drawImage(img, x + (QR - w) / 2, y + (QR - h) / 2, w, h);
  } else if (input.payload) {
    const m = qrMatrix(input.payload);
    const quiet = 2;
    const cell = Math.floor(QR / (m.length + quiet * 2));
    const side = cell * m.length;
    const ox = x + (QR - side) / 2;
    const oy = y + (QR - side) / 2;
    g.fillStyle = '#000000';
    m.forEach((row, r) => row.forEach((dark, c) => { if (dark) g.fillRect(ox + c * cell, oy + r * cell, cell, cell); }));
    g.fillStyle = '#1b1712';
    // The PromptPay logo goes in the middle, on white; the code's error correction covers it.
    const { plate, logo } = logoBox(m.length);
    g.fillStyle = '#ffffff';
    g.fillRect(ox + plate.x * cell, oy + plate.y * cell, plate.w * cell, plate.h * cell);
    g.drawImage(await loadImage(PROMPTPAY_LOGO_URL), ox + logo.x * cell, oy + logo.y * cell, logo.w * cell, logo.h * cell);
    g.fillStyle = '#1b1712';
  }
  y += QR + 24;

  if (input.note) {
    fit(input.note, 24, 500, W - PAD * 2);
    g.fillStyle = '#6b6258';
    g.fillText(input.note, W / 2, y);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/png'));
}

/** Opens the phone's share sheet with the picture; where that is missing, saves the picture instead. */
export async function sendCard(blob: Blob, name: string, text: string): Promise<'shared' | 'saved' | 'cancelled'> {
  // The name comes from what people typed, so keep only letters, digits and dashes in the file name.
  const safe = name.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'pay';
  const file = new File([blob], `${safe}.png`, { type: 'image/png' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}

/** A picked QR picture, shrunk so it is cheap to keep and to send. */
export async function shrinkImage(file: File, max = 720): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.9);
}
