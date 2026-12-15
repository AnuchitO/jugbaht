# JugBaht user research, round 3 (final)

Same method and limits as rounds 1 and 2: AI-simulated personas, not real users. Mali and Ben were first interrupted by the browser tooling (four testers at once) and re-run alone.

## Result
**No blocker in any of the five reports.** Every number checked by hand matched to the satang. Ben's two phones converged to identical balances after about six link exchanges, including edit vs edit and edit vs delete. The saved "needs your decision" question survived a reload and blocked sending until answered.

Round 2 fixes confirmed on screen: R2-01, R2-02 (mostly), R2-03, R2-04, R2-05, R2-07.

## Found in round 3 and fixed
- Drag a slider, then drag back after "Spread" did not restore others (major, Ton): drags now always start from the first position until something else is touched.
- Undo bar covered Back, header controls and tabs (major, Somchai): moved below the header; hidden while a form is open; named items; Undo from another trip switches back to it.
- Many controls under 44 px on phones (major, Somchai): tabs, chips, form fields, mode buttons, steppers, rows enlarged.
- Conflict dialog could show two identical-looking versions (major, from code): now lists each person's share.
- Taking an unnamed place left you as "Person 3": now asks for your name.
- Dialogs stayed open when Back was pressed; amount field appended to old text; message "ticked but has 0" grammar; all-equal amounts saved as uneven; Thai title wrapped mid-word.

## Still open (minor, known)
- Two people claiming one unnamed place merge into one person; links have no checksum (a flipped character can fail late).
- Untouched Percent split is 16.67×4 / 16.66×2; +/- steps are coarse; the last untyped person quietly takes the remainder.
- Undo bar and floating "+ Expense" can still cover a row briefly; old drafts persist until cleared.
- Removing a person then undoing the deletion of their expense brings them back.
- The conflict screen has not been tested on real two-device conflicts for identical-looking edits.
- Not re-verified by testers after the final fixes (checked by tests and build only): drag-back, bar position, tap sizes.
- Text size ignores browser settings; no Thai interface; no PromptPay QR; no backend.
