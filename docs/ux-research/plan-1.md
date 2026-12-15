# Plan after round 1

IDs refer to [round-1.md](round-1.md).

## Fix now

**Money and data (P0)**
- R1-01/02: ignore a second tap on Mark paid or Delete within 0.6 s. Undos stack, last 30 s, and other messages do not replace them.
- R1-03: commas only as thousands separators; `12,50` is refused with a hint.
- R1-04/07: opening a link reports what changed. If both sides changed the same expense, ask which to keep.
- R1-05: tabs re-read "who I am"; saving merges instead of overwriting.
- R1-06/16: typed split values are never changed by later typing. Show what is left or over, with "Spread in proportion". Dragging and +/- still balance themselves (owner requirement). Keep values when switching split mode.

**Mistakes and confusion (P1)**
- R1-08: say friends get their own copy; "Send your changes" after edits on a shared trip.
- R1-09/10: offer to add a late joiner to earlier expenses; a friend takes over an unnamed place instead of adding one.
- R1-11/12/13/14/15: inputs fit their numbers; rows wrap at 320 px; part payment opens under its row; headings stay; "you" only for you.
- R1-17: short group message by default, details optional.
- R1-18/19/20/21/22: longer Undo, confirm trip deletion, 44 px targets on touch, Escape cancels editing, visible focus, errors next to the button.

**Cheap annoyances (P2)**
- R1-23, 24, 25, 26, 27, 28, 29, 30, 32, 35, 36, 37 (share ratio only), 38.

## Not in this round
- R1-31 (rem sizing), R1-33 (skip link, drawer focus), R1-34 (keeping a dismissed invite).
- R1-39 to 43: need a backend or are new features.
