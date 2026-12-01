# Drawing brief: drink unlocks

Open a new session with: "Read briefs/drawing.md and do it. Use a workflow."

## Goal
Draw the 49 new drinks in HANDOFF §15 and make the fixes §15 lists for
existing glasses, delivered as bolitho diffs to whist/index.html. A wiring
session (briefs/wiring.md) runs alongside; the split below keeps the two
from editing the same code.

## Read first
- CLAUDE.md: read-only mode, the bolitho diff format, the composite.
- HANDOFF §0, §9 (glass conventions, garnish and straw rules, the 80x120
  box), §11 (tokens, dark mode) and §15 (key, name, grade and glass notes
  for every drink).

## You own
- Outline constants, the d* gradients in the hidden SVG, garnish helpers.
- DRINKS entries: key, label (the §15 Name) and art fields only.
- drinkSVG's crown hook: give it an always-on option so the sambuca flame
  sits on the liquid and grows with the fill.
- The stout/harp split: "stout" loses HARP; the new "harp" drink has it.
- Relabels: "lager" becomes Stein, "spritz" becomes Spritz.
- Fixes: a smaller wine-bottle label clear of the lower liquid, a lighter
  red-wine bottle glass, a stronger Lime & Soda tint.

## Don't touch
drinkFor, the drink picker, the shelf, the player page, the winner panel,
any unlock logic, and HANDOFF §15. The wiring session owns them.

## Fan-out
One agent per glass family. Each returns code text, not diffs, with every
id prefixed by its drink key so agents can't clash:
1. Stout family: stout without the harp, harp, zero, half, plus the relabels.
2. Pints: lagerpint (new straight lager glass), snakebite, cracked, plastic.
3. Highballs: bloodymary, bomb, miamivice, plus the Lime & Soda tint.
4. Flutes and bottles: prosecco, goldleaf, bucksfizz, blackvelvet, tower,
   plus the wine fixes.
5. Mugs: toddy, mulled, irishcoffee, cocoa.
6. Spirits: whisky, whiskysour, dentures, brandy, absinthe, sangria.
7. Big vessels: jug, pitcher, claret, port, fishbowl, yard.
8. Level is a height: cigarette, candle, thermo, battery, swearjar,
   hourglass, sambuca, plus the always-on crown hook.
9. Oddities and trophies: milk, petrol, lava, snowglobe, skull, baby,
   ivdrip, cone, cup, podium.
Only the main session turns that code into hunks, in file order, against
one composite.

## Check before any diff
Render every glass at 0, 25, 50, 75 and 100% full as an inline contact
sheet, at 80x120 and at phone size 66x99, light and dark. Grade A glasses
must read at a glance. Redraw any that don't before diffing.

## Rules
- Every glass fills the 80x120 box, liquid between top and bot. Fill is
  linear in height, so a waist, bulb, neck or heel distorts the reading.
- No long stems. No brands, wordmarks or logos: the repo is public.
- Clip ids unique on the page. Garnishes stay inside the glass; straws and
  picks stand behind it (§9).
- Non-drink vessels keep their level as a height and stand upright.

## Done when
- Every §15 key has a DRINKS entry and the contact sheet has been reviewed.
- HANDOFF §9 is updated: the glass list, the flame hook and a one-line
  history note.
- You've given the git rm command for this brief, for the Zed terminal.
