# Sync

The app never waits for the network. Each edit is an **op** appended to a log on the device; the screen is computed from that log. A server only has to store ops, put them in order, and hand them back.

Point the app at it with `VITE_SYNC_URL=https://api.example.com` at build time.

## The one endpoint

`POST {VITE_SYNC_URL}/sync`

```jsonc
// request
{ "deviceId": "…", "cursor": 41, "ops": [ /* up to 200 unsent ops, oldest first */ ] }

// response
{
  "ops": [ /* ops after `cursor`, each with `seq` */ ],
  "cursor": 57,
  "rejected": [ { "id": "…", "reason": "Shown to the user" } ],
  "more": false
}
```

Op shapes are the `Op` type in [`src/domain/ops.ts`](../src/domain/ops.ts). `tests/fakeServer.ts` is a working in-memory example.

## What the server must do

1. **Ignore ids it already has.** Clients resend after a lost reply.
2. **Validate** each new op with `problem(replay(log), op.tripId, op)` from `src/domain/ops.ts`. Refused ops go in `rejected`.
3. **Number** accepted ops with a `seq` that only goes up, in the order received.
4. **Answer for every op sent**: each one is either in `ops` or in `rejected`, even if that exceeds the page size.
5. **Never skip a seq below the returned `cursor`.** With concurrent writers, assign `seq` inside a serialised transaction.

## How conflicts resolve

| Two devices do this offline | Result |
| --- | --- |
| Add different expenses | Both kept |
| Rename the same person | The name the server receives last wins; their expenses are unaffected |
| Edit the same expense or trip name | The one the server receives last wins (whole record) |
| Delete and edit the same expense | Deleted |
| Remove a person, and use them in an expense | Person stays |
| Record a payment with the same payer, receiver and amount | Recorded once, so two people logging one handover don't double it. Two separate identical handovers logged apart also merge |
| Add two people with the same name | Both kept, the second shown as "Name (2)" |

## Still to decide with the backend

These are not in the app yet, and the server must not be exposed without them.

- **Accounts and access.** Which trips may a device read and write? The server must filter `ops` and check writes per user; `deviceId` proves nothing. The app already sends cookies (`credentials: 'include'`), so configure CORS for that or serve the API from the same origin.
- **Joining a trip.** An invite link or code, and a way to fetch a trip's history from the start for someone who joins late (the single `cursor` assumes their visible trips don't grow).
- **Log growth.** Fine for trips; add snapshots if logs reach many thousands of ops.
- **Syncing while the app is closed.** Today it syncs on open, on reconnect, on return to the tab and every 30 seconds. Background Sync would add this in Chromium browsers only.

The sample trip is never sent.

## Invite links today

Until there is a server, **Invite** packs the trip's ops into the URL fragment (`#join=…`, see `src/store/invite.ts`). Opening it merges those ops by id, then asks who you are. It is a snapshot: nothing updates until a newer link is opened.

When the backend arrives:

- The link should carry an unguessable, revocable token instead of the data.
- "Who are you?" is stored per device only, so two people can pick the same name. Record claims on the server if that matters.
- **Delete trip** is an op that would delete the trip for everyone once synced. Add a "leave trip" action that stays on the device before turning sync on.

