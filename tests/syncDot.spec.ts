import { describe, expect, it } from 'vitest';
import { syncDot } from '../src/store/syncDot';

const base = { status: 'synced' as const, online: true, waiting: 0 };

describe('the dot next to a trip name', () => {
  it('is green only when everything is synced', () => {
    expect(syncDot(base).state).toBe('synced');
    for (const other of [
      { ...base, waiting: 1 }, { ...base, status: 'error' as const }, { ...base, online: false },
      { ...base, status: 'syncing' as const }, { ...base, status: 'local' as const },
    ]) expect(syncDot(other).state).not.toBe('synced');
  });
  it('says changes are safe and will sync when the server is back', () => {
    const d = syncDot({ ...base, status: 'error', waiting: 2 });
    expect(d).toMatchObject({ state: 'waiting', title: 'Not synced yet', refresh: true });
    expect(d.text).toMatch(/safe on this phone/);
    expect(d.text).toMatch(/as soon as it is back/);
  });
  it('says you are offline, with no button that could not help', () => {
    const d = syncDot({ ...base, online: false, waiting: 1 });
    expect(d.text).toMatch(/offline/i);
    expect(d.refresh).toBe(false);
  });
  it('explains there is no server yet, and where sharing is', () => {
    const d = syncDot({ ...base, status: 'local' });
    expect(d).toMatchObject({ state: 'local', refresh: false });
    expect(d.text).toMatch(/Invite friends/);
  });
  it('shows it is working while syncing', () => expect(syncDot({ ...base, status: 'syncing', waiting: 1 }).state).toBe('syncing'));
  it('calls a short wait "a moment", not a problem', () => {
    expect(syncDot({ ...base, waiting: 1 }).text).toMatch(/in a moment/);
  });
  it('never uses alarming words', () => {
    const all = [base, { ...base, waiting: 1 }, { ...base, status: 'error' as const }, { ...base, online: false }, { ...base, status: 'local' as const }];
    for (const input of all) expect(syncDot(input).text + syncDot(input).title).not.toMatch(/error|fail|problem|lost|warning|wrong/i);
  });
});
