/**
 * An invite link carries the trip's ops in the URL fragment, which browsers never
 * send to a server. A backend can later replace the payload with a short token.
 */
import { replay, toTrips, type Op } from '../domain/ops';
import type { Trip } from '../domain/types';

const PREFIX = '#join=';
const MAX_LINK = 300_000;
const MAX_JSON = 2_000_000;

export interface Invite { trip: Trip; ops: Op[] }

async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(chunks).arrayBuffer());
    size += value.length;
    if (size > limit) throw new Error('Too large');
    chunks.push(value);
  }
}

const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function inviteLink(ops: Op[], base: string): Promise<string> {
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(ops)), new CompressionStream('deflate-raw'));
  return `${base}${PREFIX}${toText(packed)}`;
}

export const isInvite = (hash: string) => hash.startsWith(PREFIX);

const TOKEN = '#t=';
/** A link made by the server: a short token, with the trip kept on the server. */
export const tokenLink = (token: string, base: string) => `${base}${TOKEN}${token}`;
export const inviteToken = (hash: string) => {
  const token = hash.startsWith(TOKEN) ? hash.slice(TOKEN.length) : '';
  return /^[A-Za-z0-9_-]{1,128}$/.test(token) ? token : '';
};
export const isTokenLink = (hash: string) => hash.startsWith(TOKEN);

const short = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 128;
function isOp(value: unknown): value is Op {
  const op = value as Op;
  return !!op && short(op.id) && short(op.tripId) && short(op.deviceId) && short(op.type) && short(op.at)
    && (op.by === undefined || short(op.by)) && Number.isSafeInteger(op.clock) && op.clock >= 0 && op.clock < 1e12;
}

/** The trip inside a list of ops that came from outside, or null. Anyone can write one, so trust nothing. */
/** `numbered` keeps the server's order numbers, for ops that came from the server itself. */
export function fromOps(data: unknown, numbered = false): Invite | null {
  if (!Array.isArray(data) || !data.length || !data.every(isOp)) return null;
  // One link, one trip: it must not be able to touch any other.
  if (data.some((op) => op.tripId !== data[0]!.tripId)) return null;
  const ops = data.map(({ seq, rejected: _, ...op }) => (numbered && Number.isSafeInteger(seq) ? { ...op, seq } : op) as Op);
  const trip = toTrips(replay(ops))[0];
  return trip ? { trip, ops } : null;
}

/** Null when the link is damaged or is not an invite. */
export async function readInvite(hash: string): Promise<Invite | null> {
  if (!isInvite(hash) || hash.length > MAX_LINK) return null;
  try {
    const bytes = await pipe(toBytes(hash.slice(PREFIX.length)), new DecompressionStream('deflate-raw'), MAX_JSON);
    return fromOps(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}
