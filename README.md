# JugBaht

Split trip costs and see who pays whom. Offline first: trips are saved on the device (IndexedDB) and the app works without a network once loaded. There is no server yet; set `VITE_SYNC_URL` when there is one (see [docs/sync.md](docs/sync.md)).

## Commands

```sh
bun install        # install
bun run dev        # develop
bun run test       # unit tests (Vitest; plain `bun test` runs Bun's own runner instead)
bun run build      # type check and build to dist/
bun run preview    # serve the build
```

## Layout

- `src/domain` money, splitting, settlement and the change log rules (amounts are whole satang). Pure TypeScript, meant to be shared with a server
- `src/store` on-device storage and sync
- `src/components` UI; the board is `SettleStage.vue`
- `src/styles/theme.css` colours, type and controls, light and dark
