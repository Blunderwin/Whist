# Wiring brief: drink unlocks

Open a new session with: "Read briefs/wiring.md and do it."

## Goal
Build the drink unlock system in HANDOFF §15, delivered as bolitho diffs to
whist/index.html. A drawing session (briefs/drawing.md) runs alongside and
adds the new DRINKS entries; the split below keeps the two from editing the
same code.

Two hot spots. Put UNLOCKS away from DRINKS: drawing appends entries just
above its closing bracket, and drinkSVG follows straight after drinkFor, so
no hunk of yours may quote those lines. drinkFor already falls back to stout
and keeps any saved pick that has a DRINKS entry; leave it alone unless the
spec needs more. In HANDOFF §9, put your cross-refs only in Shelf look and
Favourite drink; drawing edits the glass list and Spilling head.

## Read first
- CLAUDE.md: read-only mode, the bolitho diff format, the composite.
- HANDOFF §0, §5 (Championship), §8, §9 (shelf, picker), §10 (100 Club,
  regulars, streaks, records, the bottle job rule) and §15 (the spec).

## You own
- A new UNLOCKS table keyed by drink key: tagline, unlock rule, locked
  type (Shown, Hint or Secret), hint line, unlock text, picker group and
  any Twist route.
- The unlock computation.
- The drink picker: drinks grouped under §15's headings, locked tiles
  shown as Shown, Hint or "??", locked drinks not selectable.
- drinkFor: an unpicked player falls back to plain stout. A saved pick is
  never taken away.
- The drink name on the shelf, under each glass.
- A Drinks section on the player page: every unlocked drink with name,
  tagline and unlock, then locked ones by their locked type.
- The winner panel's "Unlocked" callout for the game just finished.
- HANDOFF §15.

## Keep apart from drawing
Keep UNLOCKS separate from DRINKS, because the drawing session is adding
DRINKS entries at the same time. Skip any UNLOCKS row whose key has no
DRINKS entry yet. Don't touch outline constants, gradients, DRINKS entries,
drinkSVG or HANDOFF §9's glass text.

## Compute
- One pass over both modes' finished games in finishedAt order, cached
  until the game count changes.
- Per lower-cased name: the set of unlocked keys plus the game that
  unlocked each, so the winner panel can name new ones.
- Reuse leaders, totals, isChampionship, the 100 Club constants, SPLIT_G,
  hofGamesByName and HOF_MIN_GAMES, and the existing streak and record
  passes, including bottle job. Confirm each is in scope by reading it.

## Make it hold up
- Ties count as wins (leaders().winners). A night runs 6am to 6am, device
  time.
- Empty names, offline launch (the games mirror), 2-player games, team
  games where the 100 Club excludes them.
- Re-editing a finished game: unlocks recompute and saved picks survive.
- A double tap in the picker.

## Shelf name
It sits on the plank face under the glass and may wrap to two lines at
66px. Keep the --plank sum in .shelf right (§9).

## Done when
- A sweep (CLAUDE.md) comes back clean across Whist, Twist and Stats.
- HANDOFF §15's status says built, with cross-refs from §9 and §10.
- You've given the git rm command for this brief, for the Zed terminal.
