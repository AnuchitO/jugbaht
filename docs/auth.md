# Identity and permissions

Principle: **nobody has to sign in.** Open a link in the browser, tap your name, and you are in. Signing in later only makes your place safer and lets you set your own name.

## Built in the app now (no server needed)

| What | How |
| --- | --- |
| Join from the browser | Invite link opens the trip in the web app; "Who are you?" picks a place. No install, no account. |
| Owner | Whoever starts a trip owns it (`trip.owner` op). Trips from before owners existed have none, and anyone may delete those. |
| Delete for everyone | Owner only. Refused by `problem()`, which a server runs on every op too. |
| Hand over | `trip.owner`: only the owner can. A member can take ownership only while nobody owns the trip. |
| Leave | Device-local. Hides the trip here, frees your name (`member.release`), and an invite link brings it back. The owner must hand over first when others are on the trip. |
| Track first join | `member.claim` stores `claimedBy` (device) and `joinedAt`. `joinedAt` survives a later release. |
| One person per name | The first claim in server order wins. A loser is asked "Who are you?" again. Taken names show "Already joined". |
| Free a name | The owner (or the claimant) can release it, for a lost or replaced phone. |
| Everything else | Any member can add or edit; edits are in the history and can be restored. |

## What the server enforces (jugbaht-api)

On a phone alone, `by` and `deviceId` are claims the phone makes about itself, so the app's checks only stop mistakes. With a server (`VITE_SYNC_URL`), these move to the server and cannot be bypassed by editing the app:

| Was in the app | Now on the server |
| --- | --- |
| `deviceId` as identity | The device picks a secret once; the server stores its hash. Every request carries `Authorization: Device <id>.<secret>`. |
| `by` set by the client | Overwritten with the place that device claimed. A device with no place can only add, rename or claim a person. |
| Owner and claim rules in `problem()` | The same rules, ported to Go (`internal/rules`) and run on every op. |
| Anyone with the link has the trip | Access is per device: creating a trip or redeeming an invite grants it, leaving removes it. Ops are only sent to devices with access. |
| Invite = the trip inside the URL | Invite = a token. Unguessable, expires, owner can turn it off; a late joiner gets the whole history. |
| Leave only hid the trip | `POST /leave` removes access and frees the name. |
| Field checks in the forms | Re-run on the server, unknown fields dropped, size and rate limits. |

Still on the phone only, on purpose: the PromptPay number and QR image, nicknames, which trips you left, and your username until you sign in.

Limits: the app still validates for quick feedback, and the Go rules must be kept in step with `src/domain/ops.ts`. Removing a person from a trip does not remove their device's access yet.

## Signing in later (optional upgrade)

1. First visit: the device is an anonymous identity (`deviceId`) with its claims. This is what the app does today.
2. Sign in (Google, Apple, or an emailed link): the server **links the account to that device and to its claims**. No history is lost and the trip does not change.
3. After that, claims belong to the account. A new phone signs in and gets its place back automatically, so the owner does not need to free the name.
4. The account can hold a name and a pay method that follow the person (today `username` and the PromptPay number live only on the device).
5. Signing out leaves the trips as they are; the account is not needed to read a trip you joined by link on that device.

Not decided: whether a device that was never signed in may keep writing after N days, and how two accounts merge if one person signs in on two devices that each claimed a place.
