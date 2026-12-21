/** Which build is running, so a bug report can say exactly what was on screen. Filled in at build time (vite.config.ts). */
export const APP_VERSION: string = __APP_VERSION__;
/** Short git commit of the build, or "dev" when it was not built from git. */
export const APP_COMMIT: string = __APP_COMMIT__;
/** When the build was made, as an ISO time. */
export const BUILT_AT: string = __APP_BUILT_AT__;

/** The version of the sync API (docs/sync.md) this app speaks. Raise it when that contract changes. */
export const SYNC_API_VERSION = 1;

/** One line for the screen: "v1.0.0 · 547defb · API v1". */
export const VERSION_TEXT = `v${APP_VERSION} · ${APP_COMMIT} · API v${SYNC_API_VERSION}`;
