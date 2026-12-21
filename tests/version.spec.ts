import { describe, expect, it } from 'vitest';
import { APP_COMMIT, APP_VERSION, BUILT_AT, SYNC_API_VERSION, VERSION_TEXT } from '../src/version';
import pkg from '../package.json';

describe('the version shown in the app', () => {
  it('is the package version', () => expect(APP_VERSION).toBe(pkg.version));
  it('names the commit it was built from', () => expect(APP_COMMIT).toMatch(/^([0-9a-f]{7}|dev)$/));
  it('has a real build time', () => expect(Number.isNaN(Date.parse(BUILT_AT))).toBe(false));
  it('reads as one line with the API version', () => expect(VERSION_TEXT).toBe(`v${pkg.version} · ${APP_COMMIT} · API v${SYNC_API_VERSION}`));
});
