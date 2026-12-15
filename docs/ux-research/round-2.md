# JugBaht user research, round 2

Same method and limits as [round 1](round-1.md): five AI-simulated personas on the real app (not real users). They first re-checked the round 1 fixes, then looked for new problems. Full reports were written by each tester; this is the consolidated list.

## Result of the round 1 fixes
Confirmed fixed on screen: double taps on Mark paid and Delete (R1-01/02), comma amounts (R1-03), two tabs and "who I am" (R1-05), part payment form position (R1-13), headings and "Mark paid" (R1-14), "you" wording (R1-15), short group message (R1-17), trip deletion confirmation, Undo after saving an edit, the invite wording and "Send them" reminder, late-joiner checklist, taking an unnamed place, damaged-link message, three rounds of two-way edits ending identical on both phones.

## New problems found, and what was done

| ID | Severity | Problem | Seen by | Fix |
|---|---|---|---|---|
| R2-01 | Blocker (introduced in round 1) | After saving an edit, the "Add" form held the old expense, one tap from a duplicate. | Nat, Somchai, Ton, Ben | No reset during an edit save; draft not saved from stale values. Checked on screen. |
| R2-02 | Blocker (introduced) | The 30 s Undo bar covered "Save changes" and other buttons; tapping there reverted a previous change. | Mali, Ton, Ben, Somchai | Bar moved to the top, one line, dismiss button, 20 s, hidden while the phone form is open, guarded against double taps, Ctrl/Cmd+Z, named items, superseded undos retired. |
| R2-03 | Blocker | Typing a new total silently rewrote amounts that were already typed. | Ton | Typed values are never rescaled; only untyped people share what is left; left/over is shown. |
| R2-04 | Blocker | Closing "Which one is right?" threw the question away and left an unchosen result; sending a link afterwards spread it. | Ben, Somchai | Questions are kept on the device with a "needs your decision" bar; sending is blocked until answered; each question names the expense with large amounts. |
| R2-05 | Major | A ticked person with 0 was silently left out of an uneven split. | Ton | Saving is refused with their name. |
| R2-06 | Major | Dragging drained others and dragging back did not restore them. | Ton | Each drag recalculates from where it began. |
| R2-07 | Major | An edit form left open in a second tab could silently revert the other tab's change. | Nat | The form reloads and says so. |
| R2-08 | Major | Two friends using one group link can claim the same unnamed place; the later one wins and the report said "Nothing new". | Ben | Report now counts name changes. **Not fully solved:** two claims on one place still merge into one person. |
| R2-09 | Minor | Phone: split names cut to 3 letters; expense rows tall; payment buttons under 44 px; stepper focus ring clipped; join dialog names cut; edit field showed 350.5; "left to assign" bar hid the last row; "Copy" wording. | various | Fixed. |

## Still open (known)
- R2-08 (two claims on one unnamed place).
- An untouched Percent split is not exactly equal (16.67/16.66).
- Payment ids can merge two genuine equal payments made on two phones without a link in between.
- Text size ignores the browser setting (rem), skip link and drawer focus, keeping a dismissed invite, whole-baht rounding, Thai interface, PromptPay QR, backend sync.
