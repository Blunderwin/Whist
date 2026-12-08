# Six-suit brief: online Whist with Stout and Lager

Not started. Open a new session with: "Read briefs/six-suits.md and HANDOFF
§16, §17 and §21. Settle the open decisions, then build phase 1."

## Goal
An online Whist table can use a six-suit deck: spades, hearts, diamonds,
clubs, plus Stout and Lager. That makes 78 cards, so tables of 3 to 7
players get the full 10 hands (52 cards gives 7 players 7 hands). Online
only: Real cards, Practice, the Tutorial, the Bot lab and Bridge stay on
the standard deck.

## Read first
- CLAUDE.md: read-only mode, the bolitho diff format, the composite.
- HANDOFF §0, §3, §10, §11 (Look & Feel), §16 (Online Play), §17 (Bots &
  Practice), §21 (Player Settings: suit order).

## Where things stand (checked Dec 2026)
- Cards are rank + suit strings ("TS"). Every server rule reads the suit as
  the last character and the rank through cw_ol__rank, so a new suit letter
  needs no change in cw_ol__play, cw_ol__tick, cw_ol__undo or cw_ol__rank.
  Each card is still unique, so there are none of the duplicate-card
  problems a double deck would bring.
- Hard-coded four suits on the server: cw_ol__deal (the deck's suit list),
  cw_ol__trumps (accepts N S H D C only), cw_ol_start (cap
  least(10, 52 / n), 13 for 2 players).
- cw_ol_create takes no deck option; it stamps settings with startCards,
  scoring and clocks. cw_ol_rematch copies settings whole.
- Page, four suits in: OL_SUIT (glyphs), olRed and the H/D red checks in
  the scoresheet, trumps chip, done screen and game record (trTag, tc,
  trg, and the record line in the Hall of Fame), SUIT_ORDERS and
  olSuitSeq / olSortHand (§21), SUITS (the trumps picker), startCap.
- Stats: splitOnline puts online games into state.games.online, which
  withOnlineGames feeds to the Hall of Fame and online Elo. The trumps
  stats keep counts per suit (suitGrid, trumpsBySuit).
- Bots: the engine numbers cards 0-51, and its fast play-outs give each
  seat four 13-bit suit masks. The fitted bid models (B_EST2, B_EST3) are
  four-suit. Bots can't play six suits without a port (see Later).

## Shape
- Table setting: settings.suits, 4 or 6. Missing means 4, so every
  existing table and game record reads as today.
- Deck: 13 ranks × 6 suits. The cap becomes least(10, 13 × suits / n), with
  13 for 2 players as now. At 7 players, 70 of the 78 cards are dealt.
- Trumps: the highest bidder picks No trumps or any of the six suits.
  The timeout's "longest suit" pick works unchanged.
- Look: Stout and Lager get small pint-glass pips drawn in currentColor
  (Stout a dark stout pint, Lager a straight lager glass, in the line of
  the drink art), coloured stout-brown and lager-gold against the red and
  black of the standard suits. The pip and colour come from one suit
  table that replaces OL_SUIT and every H/D colour check.
- Host form: a "Deck" row, Standard / Six suits, as a segGrp row. The
  lobby, Open tables and the done screen say "Six suits".

## Open decisions [recommendation]
1. Suit letters. Stout and Lager need one letter each that isn't a rank
   (23456789TJQKA) or a current suit or N. [B for Stout ("the black
   stuff"), L for Lager.]
2. Pips: inline SVG, or the beer emoji. Emoji draw in colour and ignore
   the theme's text-style suits. [SVG. Plain-text spots such as aria
   labels and the tab title use the suit's name instead.]
3. Bots at six-suit tables. [Not in this brief. cw_ol_add_bot refuses at a
   six-suit table, and the Online bots form stays on the standard deck.
   A later brief ports the engine (see Later).]
4. Ratings and stats. Six suits is a different game: more hands, trumps
   one suit in six. [Keep the games out at first: splitOnline sends
   settings.suits 6 games to their own list, left out of the Hall of
   Fame, online Elo and the card baselines. Revisit once a few dozen have
   been played.]
5. Who can host one. [Admin only at first (§14), then everyone.]
6. Suit order (§21). [The player's four-suit order, then Stout, then
   Lager. Trumps on the left still moves the trump suit first, Stout or
   Lager included.]

## Phases
1. Server, in the SQL editor. cw_ol_create gains p_suits (4 or 6, default
   4): drop the old signature in the same transaction so the API sees one
   function, and grant anon again. It stamps settings.suits. cw_ol_start's
   cap reads settings.suits. cw_ol__deal builds its suit list from it.
   cw_ol__trumps accepts B and L only at a six-suit table. cw_ol_add_bot
   refuses at one (decision 3). Test a 7-seat table from the SQL editor:
   10 hands, every card dealt once, trumps in Stout.
2. Page. The suit table (letter, pip, name, colour class) replaces OL_SUIT
   and olRed, and every H/D check reads it. The pips and colours go in.
   olSuitSeq and olSortHand handle six suits. The trumps picker shows the
   table's suits. The Deck row goes in the host form, and the "Six suits"
   label in the lobby, Open tables and the done screen. startCap takes the
   deck size.
3. Stats: the splitOnline route (decision 4). Check that a six-suit game
   never reaches the per-suit trumps stats.
4. HANDOFF: §3 (settings.suits, cw_ol_create's signature), §16 (six-suit
   tables), §11 (the new pips and colours), §21 (suit order), §13 (bots
   on six suits as an open item).

## Later (its own brief)
Bots on six suits: card numbers 0-77, six suit masks a seat in bRoll4 and
bPick4, the suit loops in bPick4, bRand4 and bBestTrump, the void bits,
bExact, and refitted bid models. The engine copy in cw-bot and the lab
tools follow.

## Rules
- Four-suit tables behave exactly as today. A game record without
  settings.suits is a standard-deck game.
- The server stays the referee. A hand leaves the server only in its
  owner's view.
- Real cards, Practice, the Tutorial, the Bot lab and Bridge are
  unchanged.
- The repo is public: nothing but the anon key in the file.

## Estimate
About two sessions: one for the server and the table screen playing a
six-suit game end to end, one for the host form, labels, stats routing
and HANDOFF. Bots are two or three more, in their own brief.

## Done when
- The decisions above are settled and recorded in HANDOFF.
- Phases 1-4 have landed, or what's left has moved to HANDOFF §13.
- You've been given the git rm command for this brief, for the Zed
  terminal.
