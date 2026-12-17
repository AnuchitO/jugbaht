import type { SyncStatus } from './sync';

export interface SyncDot {
  /** Green only when everything is on the server. Every other state is a quiet grey dot. */
  state: 'synced' | 'waiting' | 'syncing' | 'local';
  title: string;
  /** What the dot means, in plain words, shown when it is tapped. */
  text: string;
  /** Whether "Sync now" is worth offering. */
  refresh: boolean;
}

/** What the small dot next to a trip's name says. Never alarming: grey means "not yet", not "wrong". */
export function syncDot(input: { status: SyncStatus; online: boolean; waiting: number }): SyncDot {
  const { status, online, waiting } = input;
  if (status === 'local') {
    return {
      state: 'local', title: 'Saved on this phone', refresh: false,
      text: 'No server is connected yet, so nothing is shared automatically. Everything you add is safe on this phone. To share this trip, use Invite friends.',
    };
  }
  if (!online) {
    return {
      state: 'waiting', title: 'Not synced yet', refresh: false,
      text: 'You are offline. Everything is safe on this phone and will sync as soon as you are back online.',
    };
  }
  if (status === 'error') {
    return {
      state: 'waiting', title: 'Not synced yet', refresh: true,
      text: 'The server can’t be reached right now. Everything is safe on this phone and will sync as soon as it is back.',
    };
  }
  if (status === 'syncing') {
    return { state: 'syncing', title: 'Syncing…', refresh: false, text: 'Sending and fetching the latest changes.' };
  }
  if (waiting) {
    return { state: 'waiting', title: 'Not synced yet', refresh: true, text: 'Your latest changes will sync in a moment.' };
  }
  return { state: 'synced', title: 'Synced', refresh: true, text: 'Everything is up to date with the server.' };
}
