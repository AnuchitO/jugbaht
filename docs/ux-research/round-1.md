# JugBaht user research, round 1

## Method

- Five **AI-simulated personas** used the real app in desktop Chrome, in iframes at 320, 390, 820, 1024 and 1440 px (not every screen at every size). **They are not real users.** Severity and "would keep using it" are simulated judgement, not observed behaviour.
- Personas: **Mali** (first-time organiser), **Ton** (treasurer, 6 people), **Ben** (invited friend), **Somchai** (58, weak eyesight, keyboard), **Nat** (careless and fast).
- Some text entry, focus checks and link transfers were done by script.
- The build tested was on `redesign-offline-first`, which has uncommitted changes.
- **Not tested:** real phones and on-screen keyboards, iOS/Safari, the native share sheet, real clipboard and LINE delivery, LINE's in-app browser, offline mode, install and update as a PWA, a real screen reader, the sync server, overpayment, browser Forward.
- **Open risk (suspected):** LINE's in-app browser may keep storage apart from Safari/Chrome or the installed app, so one person could join twice and lose edits. Test on a real phone.

**Evidence key:** *Seen* = a tester saw it on screen. *Code* = confirmed in source. *Seen + code* = both.
All P0 items were re-checked against the source for this summary (read, not re-run).

## Verdict

The split arithmetic held up: hand checks matched to the satang, and creating a trip and joining one were quick. The risk is in what surrounds the sums: a double tap, a comma, a second tab, an auto-filled split or a second person's edit can change or lose money data with no warning. Fix P0 before real trips; two-person editing by link is not yet trustworthy.

## P0: money wrong or data lost

| ID | Problem | Who | Evidence | Fix |
|---|---|---|---|---|
| R1-01 | Double tap on "Paid" records two different payments: the next row slides under the pointer. Each can be undone in the Paid list, if noticed. | Nat | Seen + code (`SettleUp.vue`, `record`) | Keep the paid row in place briefly, or ignore further Paid taps for about 0.5 s. |
| R1-02 | Double tap on delete removes two expenses; Undo restores only one, and the UI offers no other way back. Any new toast also discards a pending Undo, including a deleted trip's. | Nat | Seen + code (`notify` holds one Undo); trip case code only | Same tap guard. Stack undos ("2 deleted, Undo") and do not let other toasts replace them. |
| R1-03 | `12,50` is saved as ฿1,250 (`1,5` becomes 15). | Nat | Seen + code (`parseAmount` strips every comma) | Accept commas only as thousands groups; otherwise show an error. |
| R1-04 | When two people edit the same expense, one edit is silently discarded, even if it was made later, and both see "up to date". | Ben | Seen + code (`ops.ts` `inOrder` uses a per-device counter, ties by random id; the counter counts all trips on the device) | On opening a link, show replaced values and let the person choose. Ordering by edit time alone still needs the notice. |
| R1-05 | A second open tab forgets, then overwrites, "who I am", and creates trips under the old name. | Nat | Seen + code (`reload` re-reads ops only; `setMe` writes the whole stale map) | Re-read `me` and `myName` on broadcast; merge per trip when saving. |
| R1-06 | "Amounts" gives the whole untyped remainder to the last person (service and VAT included) with no warning. Over-typing also lowers values entered earlier. | Ton | Remainder seen + code; lowering code only (`rebalance.ts`) | Show "Left to assign", mark auto-filled rows, and say when a typed value changes. |

Also in the code (seen by no one): an edit to an expense that someone else deleted is dropped without notice. This is deliberate in `ops.ts`, but belongs in the R1-04 notice.

## P1: likely mistake or confusion

| ID | Problem | Who | Evidence | Fix |
|---|---|---|---|---|
| R1-07 | Opening any invite link says "<trip> is up to date", whether it changed things or is an old link. | Ben | Seen + code | Say "Added 1, changed 1" or "Nothing new in this link". |
| R1-08 | A link reads like a live shared trip, and sending changes back is hidden behind "Invite". | Mali, Ben | Seen (Mali's confusion inferred) | State "Friends get their own copy"; offer "Send my changes" after edits. |
| R1-09 | A person added later is in no existing expense; "Add me" then says "You are all square". | Ben, Ton | Seen | Say they are in none, and offer a checklist of expenses to add them to. |
| R1-10 | "Join as Ben" adds an extra person when the list still has "Person 2", "Person 3". | Ben | Code only | Offer to take over a placeholder first. |
| R1-11 | Split amount inputs clip the last digit (24691.36 shows as 24691.3). | Somchai | Seen + code (52 px input) | Size the input to its content. |
| R1-12 | At 320 px a large amount squeezes the expense title to a few characters per line. | Somchai | Seen | Wrap the row: title above, amount and buttons below. |
| R1-13 | "Other amount" opens its form off screen, so it seems to do nothing. | Ton | Seen + code | Open it at the tapped row and scroll into view. |
| R1-14 | After "Paid", headings vanish: "You are all square" sits above other people's rows with buttons labelled "Paid". | Mali | Seen + code | Always keep "Between others"; label the button "Mark paid". |
| R1-15 | Another person's breakdown says "Nok paid you back" when Nok paid Art. | Ton | Seen + code (`breakdown.ts`) | Use "you" only for the device owner. |
| R1-16 | Shares above 1,000 are silently lowered to 1,000; switching split mode throws away typed values. | Ton | Cap code only; discard seen + code | Explain the limit or raise it; keep values across modes. |
| R1-17 | The group message is a long ledger that buries who pays whom. | Mali | Seen + code (`summaryText`) | Default to total and payments; "Include details" as an option. |
| R1-18 | Undo lasts 8 s, sits last in tab order and does not pause; deleting a trip needs one small tap. Payments keep a permanent Undo. | Somchai | Paid seen; delete code | Longer, pausable Undo with focus; consider confirming trip deletion only. |
| R1-19 | Small touch targets (28 to 38 px), with Edit and Delete side by side. | Somchai | Seen (measured) | At least 44 px on phones, starting with Edit, Delete, steppers, Paid. |
| R1-20 | Escape does not cancel an edit on desktop. | Somchai | Seen + code (only closes the phone sheet) | Clear the edit and return focus to the row. |
| R1-21 | Keyboard focus is clipped to near-invisible in the steppers and split-mode bar. | Somchai | People stepper seen + code; others code | Use an inset focus ring. |
| R1-22 | A form error can be far off screen (30 people); the over-limit message gives the wrong reason. | Nat | Seen + code | Put errors in the sticky button bar; add an over-limit message. |

## P2: annoyance

| ID | Problem | Who | Evidence | Fix |
|---|---|---|---|---|
| R1-23 | Focus drops to the page after dialogs and "Paid"; the people dialog opens on Close. | Somchai | Seen + code | Restore focus; autofocus the first name. |
| R1-24 | A half-typed expense is lost on reload, trip switch or editing another row. | Nat | Reload seen; rest code | Keep a draft per trip. |
| R1-25 | After a reload with the phone form open, the first Close does nothing. | Nat | Seen + code | Initialise `sheet` from history state. |
| R1-26 | The floating "+ Expense" button covers amounts and buttons. | Mali, Ton, Somchai | Seen | Hide it on Settle up, or add space beneath content. |
| R1-27 | Toasts cover headings, rows and buttons. | Ton, Somchai | Seen | Move clear of content. |
| R1-28 | The storage icon on phones looks like a button and explains nothing. | Mali, Ben | Seen + code | Show the explanation on tap. |
| R1-29 | The first screen does not say what the app does. | Mali | Seen | Add one line under the header. |
| R1-30 | Saving an edit offers no Undo. | Ton | Seen + code | Add Undo on save. |
| R1-31 | Small grey text ignores the browser's text size; input borders are faint. | Somchai | Contrast measured; sizing code | Use `rem`, larger secondary text, stronger borders. |
| R1-32 | Screen reader labels lack context (rows of "Paid"; phone form has no dialog role; errors unlinked). | Somchai | Code only | Name person and amount; add dialog and error ARIA. |
| R1-33 | Keyboard route to the form is long; the open drawer does not take focus. | Somchai | Seen; some from DOM order | Add a skip link; manage drawer focus. |
| R1-34 | A damaged link shows only a brief toast; closing the join dialog discards the invite. | Ben | Toast seen; discard code | Persistent message; keep the invite until dismissed. |
| R1-35 | Limits apply silently: names cut at 24 characters, "999 people" becomes 30. | Somchai, Nat | Seen | State the limit. |
| R1-36 | A one-person trip has no add button on phones, yet says "Add the first one". | Nat | Code only | Say "Add another person first", with a button. |
| R1-37 | Expense shares wrap badly; equal splits show no per-person amount; breakdown omits the share ratio. | Ton | Seen | One person per line; show amounts and "3 of 13 shares". |
| R1-38 | Polish: "360.1", double scrollbar, "skip and do it later" on existing trips, vague "cannot remove", wrapping and sticky-bar overlap at 320 px. | Ton, Somchai | Seen | Tidy together. |

## Later: needs a backend or a future feature

| ID | Item | Who | Note |
|---|---|---|---|
| R1-39 | Live shared trip and short invite links (links are already about 1,000 characters and grow). | Ben, Mali | Needs a backend. |
| R1-40 | PromptPay QR beside each payment. | Mali, Ben, Somchai | Most wanted future feature. |
| R1-41 | Tax and service charge. | Ton (needs badly) | Eases R1-06. |
| R1-42 | Thai interface, at least for the shared message. | Mali (rated major) | Comprehension problem is inferred. |
| R1-43 | Optional rounding to whole baht. | Mali | Current amounts are correct. |

Receipt scanning: nobody who commented needs it much.

## Conflicts and owner decisions

**No recommendation reverses a stated owner decision.** Watch these tensions:

- **Short message vs link in message:** Mali wants a shorter summary (R1-17); Ben suggests adding the invite link to it (R1-08), about 1,000 characters more. Keep "Send my changes" separate.
- **Confirm vs Undo:** Somchai asks to confirm trip deletion; Nat's fixes and the current design rely on instant actions with Undo. Prefer the tap guard and better Undo for rows; confirm only trips, if at all.
- **Bigger targets vs narrow rows:** 44 px buttons (R1-19) worsen R1-12 unless the row wraps. Do both together.
- **Hiding the raw link:** Mali wants a short "Invite link ready" label; `ShareDialog.vue` deliberately shows exactly what will be sent.
- **Spreading the difference** (Ton, R1-06) comes close to the future tax/service feature. "Left to assign" alone fixes the silent part.

## What works, do not regress

- Satang rounding always sums to the bill (equal, shares, percent tested on screen).
- New trip asks only name and count; the names sheet opens and Enter moves through it. Thai text works.
- Join by link: big faces, one tap, no sign-up; tapping outside does not dismiss it.
- "You owe / You get" large, in words, at the top; your payments listed first.
- Add expense starts on amount, you as payer, split equally, with live shares and clear "Not included".
- Per-person breakdown that adds up to the balance; "will still owe" preview for part payments.
- Share text previewed before sending.
- Undo after delete and payment, plus the permanent Paid list.
- Removing a person who has money recorded is blocked; late joiners are not silently added to old expenses; duplicate names are refused.
- Non-conflicting adds from two devices merge without duplicates; old links do not roll data back; truncated links are rejected cleanly.
- Phone form makes the background inert and closes with Escape or Back; spoken names on icon buttons; text contrast passes AA on screens checked; no horizontal page scroll at 320 px.
