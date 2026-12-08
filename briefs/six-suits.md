# Six-suit brief: online Whist with six drink suits

Phases 1-3 landed Dec 2026. Open a new session with: "Read
briefs/six-suits.md and HANDOFF §10, §13 and §16 (Six-suit tables), then
do phase 4."

## Goal
An online Whist table can use a six-suit deck in which every suit is a
drink: Stout, Red Wine, Mojito, Rosé, G&T and Lager. 78 cards, so tables
of 3 to 7 players get the full 10 hands. Online only.

## Settled
1. Letters: S Stout, H Red Wine, C Mojito, D Rosé, G G&T, L Lager.
2. Pips: one-colour SVG shapes with sk- colour classes; plain text uses
   the drink's name.
3. Bots: none at six-suit tables.
4. Stats: six-suit games sit in state.games.onlineSix, out of every stat.
5. Hosting: admin only for now.
6. Suit order: fixed, Trumps on the left moves trumps first.

## Done
- Phase 1, server: HANDOFF §3.
- Phase 2, page: HANDOFF §16 Six-suit tables.
- Phase 3, stats and the Open tables label: HANDOFF §3, §16.

## Phase 4: HANDOFF
- §10: a line that six-suit games are kept out of the Hall of Fame and
  Elo (onlineSix).
- §13: open items: bots on six suits (Later), a six-suit stats view once
  a few dozen games exist, opening hosting to everyone.
- §17: the two splitOnline paragraphs disagree (one lacks Easy and
  Medium bot tables); collapse to one.

## Later (its own brief)
Bots on six suits: card numbers 0-77, six suit masks a seat in bRoll4 and
bPick4, the suit loops in bPick4, bRand4 and bBestTrump, the void bits,
bExact, and refitted bid models. The engine copy in cw-bot and the lab
tools follow.

## Rules
- Four-suit tables behave exactly as today. A game record without
  settings.suits is a standard-deck game.
- The repo is public: nothing but the anon key in the file.

## Done when
- Phase 4 has landed, or what's left has moved to HANDOFF §13.
- You've been given the git rm command for this brief, for the Zed
  terminal.
