import type { SyncStatus } from './sync';

export interface SyncNotice {
  text: string;
  /** Whether trying again now could help, so the refresh button is worth showing. */
  refresh: boolean;
  /** True while a sync is running. */
  busy: boolean;
}

/**
 * The one line under a trip about where its changes are, or null when there is nothing to say.
 * It is only about waiting: when everything is synced, or nothing is waiting, it stays out of the way.
 */
export function syncNotice(input: { status: SyncStatus; online: boolean; waiting: number; sharedUnsent: boolean }): SyncNotice | null {
  const { status, online, waiting, sharedUnsent } = input;
  // No server is set up: nothing to refresh, so only say so when a shared trip has changes others lack.
  if (status === 'local') {
    return sharedUnsent ? { text: 'Not connected to a server yet. Your changes are safe on this phone.', refresh: false, busy: false } : null;
  }
  if (!online) {
    return { text: 'You are offline. Your changes are safe on this phone and will sync as soon as you are back online.', refresh: false, busy: false };
  }
  if (status === 'error') {
    return { text: 'Can’t reach the server right now. Your changes are safe on this phone and will sync as soon as it is back.', refresh: true, busy: false };
  }
  if (status === 'syncing') return { text: 'Syncing your changes…', refresh: false, busy: true };
  return waiting ? { text: 'Your changes will sync in a moment.', refresh: true, busy: false } : null;
}
