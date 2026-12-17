import { describe, expect, it } from 'vitest';
import { syncNotice } from '../src/store/syncNotice';

const base = { status: 'synced' as const, online: true, waiting: 0, sharedUnsent: false };

describe('the line under a trip about syncing', () => {
  it('says nothing when everything is synced', () => expect(syncNotice(base)).toBeNull());
  it('says nothing with no server and nothing to share', () => expect(syncNotice({ ...base, status: 'local' })).toBeNull());
  it('says there is no server only when a shared trip has changes others lack', () => {
    const n = syncNotice({ ...base, status: 'local', sharedUnsent: true })!;
    expect(n.text).toMatch(/safe on this phone/);
    expect(n.refresh).toBe(false);
  });
  it('tells you changes are safe and will sync when the server is back, with a way to try now', () => {
    const n = syncNotice({ ...base, status: 'error', waiting: 3 })!;
    expect(n.text).toMatch(/server/);
    expect(n.text).toMatch(/safe on this phone/);
    expect(n.refresh).toBe(true);
  });
  it('says you are offline, with no button that could not help', () => {
    const n = syncNotice({ ...base, online: false, waiting: 2 })!;
    expect(n.text).toMatch(/offline/i);
    expect(n.refresh).toBe(false);
  });
  it('shows that it is working while syncing', () => expect(syncNotice({ ...base, status: 'syncing', waiting: 1 })).toMatchObject({ busy: true }));
  it('offers a refresh when something is still waiting after a sync', () => {
    expect(syncNotice({ ...base, waiting: 1 })).toMatchObject({ refresh: true });
  });
});
