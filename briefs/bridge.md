# Bridge brief: online Bridge with bots

Parked Dec 2026. Open a new session with: "Read briefs/bridge.md. Settle
the open decisions with me first, then scope phase 1."

## Goal
Add Bridge to the app: online play for four, with bots filling empty seats,
bidding to the family system below, and its own Hall of Fame. An over-the-
table scorer is optional.

## Read first
- CLAUDE.md: read-only mode, the bolitho diff format, the composite.
- HANDOFF §0, §3, §11, §16 (Online Play) and §17 (Bots & Practice).
  Bridge reuses §16's model, where the server deals and referees and the
  page sends moves and draws the view, and §17's practice table and bots.

## Carries over from online Whist (§16)
- Lobby, table codes, ?t= links, seat tokens, polling, the version
  counter, row locks, the events log, the turn clock, away seats.
- Server-side shuffle and deal, hidden hands, card codes (rank + suit,
  "TS"), follow-suit and trick-winner rules (olLegal on the page).
- Card animations: fly in, sweep, deal.
- The practice table (§17): a local referee whose view matches the
  server's, so the same table draws practice and online play.
- The Whist bots' engine (§17); see Bots below for what carries over.

## New for Bridge
- Exactly four seats in two partnerships, North-South and East-West.
- Auction: No bid, a bid (it must go up: 1♣ < 1♦ < 1♥ < 1♠ < 1NT < 2♣ ...),
  Double, Redouble. Three No bids after a bid end it. Four No bids pass
  the deal out.
- Declarer is the first of the winning pair to name the final contract's
  denomination. Artificial bids count, so a phony 1♣ bidder declares a
  clubs contract.
- Left of declarer leads. Dummy then goes face up for everyone and
  declarer plays both hands. Dummy's player only watches.
- Scoring: contract points, overtricks, undertricks, doubles,
  vulnerability, game and slam bonuses, honours if rubber.
- Results belong to a partnership. §0.6 "a player is a slot" doesn't
  fit; stats need a pair dimension.

## Family bidding system (as given)
Points: A 4, K 3, Q 2, J 1.
- 0-5: no bid. 5-11: responding hand. 12+: opening hand.
Openings:
- 12-16, no clear suit: 1♣ (phony club, artificial).
- 12-16, clear suit: 1 of the best suit.
- 17-20, no clear suit: 1NT.
- 17-20, clear suit: 2 of the best suit.
- 21-23: 2NT.
- 23+: 2♣.
- 7-12 points with a 7+ card suit: 3 of that suit (pre-empt).
Replies to the phony club are forced; responder can't say No bid:
- Under 5 points: 1♦ (artificial).
- Otherwise the best suit: 1♥, 1♠, 2♣ or 2♦.
General: bid back and forth to find a fit; the bid always goes up; game
is 3NT, 4♥, 4♠, 5♣ or 5♦; contract + 6 = tricks needed. The UI says
"No bid", not "Pass". The sheet's play advice (draw trumps first, then
keep trumps for control) feeds the bot's play heuristics; it isn't a rule.

## House rules beyond the sheet
The bot needs a call for every auction. "Settled" was agreed Dec 2026;
"Intuited" is a natural default the family can overrule; "For the family"
still needs their answer.

Settled: points and shape
- Total points = high-card points + 1 for each card over four in a suit.
  Shape decides the edges: a flat hand and a shapely one with the same
  high cards bid differently.
- Once a trump fit is found, the supporting hand counts shortness
  instead of length: void 3, singleton 2, doubleton 1.
- No-trump openings are judged on high-card points. 1NT needs no clear
  suit; 2NT takes any shape. A clear suit is 5+ cards.

Settled: openings
- 2♣ is always 23+.
- 2NT is any hand of 21-22, plus a bare 23 that is completely flat
  (4-3-3-3).
- Pre-empts are judged on high-card points: 7-11 with a 7+ card suit
  bids 3 of it. 12+ opens at the 1-level.

Settled: responding and competing
- 5-6 points is a judgement band: such a hand may respond or say No bid,
  depending on its shape and the bidding so far.
- Strong responses: when partner opens 1 of a suit (the phony club
  included), a responder with an opening hand (12+) must show it at
  once: a single jump in a new suit (1♥-2♠), a double raise of
  partner's suit (1♥-3♥), or a single jump to 2NT. The bot bids and
  reads it that way.
- Phony club: the forced reply stays (1♦ under 5, else the best suit). A
  no-trump reply is allowed, but only on a fairly strong hand.
- Overcalls are natural: bid your strongest suit, then normal rules.
  With an opening hand you can bid; once partner has bid, a responding
  hand is enough.
- Double is for penalties, and rare.
- Slams: RKCB (Roman Key Card Blackwood), 1430 replies. Key cards are
  the four aces and the trump king. Over 4NT: 5♣ one or four, 5♦ three
  or zero, 5♥ two without the trump queen, 5♠ two with it. After 5♣ or
  5♦ the next step up asks for the queen.
- Scoring: the host picks Rubber (with honours) or Chicago.

Intuited
- The 5-6 band: respond with a fit for partner, or a 5-card suit that
  can be shown at the 1-level. Say No bid with a flat hand, or when the
  only bid left after an intervention is at the 2-level or higher.
- Phony club no-trump reply: 1NT with 9-11, no 5-card suit (12+ is the
  single jump to 2NT). "Best suit" is the longest, even with 4 cards.
  After an opponent bids over 1♣ the reply is no longer forced.
- Responses to a natural 1♦, 1♥ or 1♠: raise to 2 with 3+ cards and 6-9;
  a new suit at the 1-level with 6+; 1NT with 6-9 and no fit. With
  10-11 and support, bid a new suit, then raise to 3. 12+ shows itself
  at once (above). A raise straight to game (1♥-4♥) is to play: 5+
  trumps and shape, under 12.
- Opener's rebid: raise partner with 4-card support, else rebid a 6-card
  suit, else no-trumps by strength.
- 1NT (17-20): No bid under 5, 2NT with 5-7, 3NT with 8+; a 5-card major
  bid at the 2-level under 8, at the 3-level with 8+.
- Strong 2 of a suit: forcing for one round; 2NT is the weak reply.
- 2♣: 2♦ is the weak reply under 8, else natural. 2NT: 3NT with 4+.
- Pre-empts only at the 3-level. Raise a pre-empt to game with 3+
  support and 15+.
- The bot doubles only when it expects the contract to go 2+ down.
- Targets: game 25 combined, small slam 33, grand slam 37.
- A passed-out deal is redealt by the next dealer at rubber. At Chicago
  the same dealer redeals, so everyone deals once and the four-deal
  vulnerability holds (Dec 2026).
- Chicago counts honours too.

For the family
- Whether the strong responses still apply after an opponent bids over
  the opening. [yes]
- Opening leads, and whether they signal at all.

## Other decisions
- Scoring form: settled. The host picks Rubber (with honours) or Chicago
  (four deals, fixed vulnerability).
- Bots at online tables: settled, required. Bridge needs exactly four,
  so bots fill empty seats and take over a timed-out seat. Where they
  run is still open: a host-run bot shows its hand in devtools, and in
  Bridge it is often the host's partner. [one Supabase Edge Function
  running the same JS bots for Whist and Bridge; adds a second deploy
  step]
- Seating: the host picks partnerships. [yes; bots seated at random]
- Turn timer: 30s is short for declarer. [30s to bid, 60s to play] On a
  timeout the bot takes the seat rather than Whist's dumb auto-move: an
  automatic No bid can wreck a partner's auction.
- Claims: declarer claims the rest; the defenders accept or play on.
  [build it]
- After each deal, show all four hands. [yes]
- Bid explanations on tap, plus alerts on artificial bids (1♣, the 1♦
  reply, 2♣), driven by the bot's rule table. [yes]
- Stats: a separate Bridge Hall of Fame, per-player Elo adjusted for
  partner, pair records. Whether deals with a bot count. [not at first]
- Where it lives: a Whist or Bridge choice when hosting in the Online
  tab [yes]; an over-the-table scorer needs a tab or a switch.
- Phone layout for own hand, dummy, trick and auction. [dummy as a
  compact strip along the top; portrait only]
- Server shape: share cw_ol_tables (a game column, one lobby list and code
  space) with Bridge-only move functions, or keep fully separate tables.
[shared lobby; built Dec 2026 as cw_br_call, cw_br_claim, and play
through cw_ol_play, which hands Bridge tables to cw_br__play]
- One file (§0.1): Bridge adds roughly 4-6k lines. [keep one file]

## Record per deal
This extends §16's card record: deck, hands, dealer, vulnerability,
auction [{seat, call, ms, auto}], declarer, contract, doubled, lead,
plays (with who physically played dummy), claim, tricks, score. Export
each deal as PBN (Portable Bridge Notation) for outside analysis.

## Bots
Start from the Whist bots (§17). Carries over nearly as is: the 0-51
card engine, bSample / bDeal (deal the unseen cards to fit card counts
and voids), bWeight (weight a sampled deal by how well it fits the
bids), the softmax choice, levels, personas, prKnow's rule that a bot
sees only its own hand plus public facts, and the Bot lab.
New for Bridge:
- One rule table for the house system above: each entry maps an auction
  context to a call and records what the call shows (point range, suit
  lengths), RKCB and the strong responses included. It drives the bot's bids,
  its reading of other players' calls, and the on-screen explanations.
- bWeight reads each call through the rule table (1♥ shows 12-16 total
  points and 5+ hearts) instead of Whist's trick estimate.
- A Bridge play policy in place of bPolicy: it plays for its side's
  tricks against the contract, not an exact bid of its own. As declarer
  it plays both hands and draws trumps first.
- Utility is the deal's score for the bot's side. Spite has no Bridge
  meaning; personas keep bias and temperature and gain a doubling
  appetite.
- Easy: rule-table bids, the play policy with random slips. Medium:
  Monte Carlo rollouts as in Whist. Hard: more samples, deals weighted
  by the auction, then double-dummy solving (all hands visible) per
sample. Run it in a Web Worker; the Whist bots think on the main
thread.
- Server CPU: Edge Functions cap a request at about 2s of CPU, and
double-dummy per sample won't fit. Server Hard gets a fixed sample
budget sized from the local lab's ms a move; full Hard stays on the page.
- The double-dummy solver also powers post-deal review ("10 tricks were
  makeable").
- Ceiling: beginner to intermediate overall. Strongest as declarer, since
  dummy halves the guessing; weakest in bidding and defence.

## Phases
People first, bots second (re-ordered Dec 2026): the family can play
while the bidding bots, the riskiest part, are built.
1. Scoring core: pure functions plus seeded test deals. Done Dec 2026
   (HANDOFF §18, tools/bridgetest.mjs). The over-the-table scorer isn't
   built: online first; revisit once the practice table exists.
2. Hot-seat practice table: one phone takes all four seats in turn,
   refereed on the phone as in §17 and never saved. Proves the auction,
   dummy, declarer play and scoring without a server or bots. Done Dec
   2026 (HANDOFF §18), with no curtain between turns; the all-hands
   review, claims and bid explanations wait for later phases.
3. Server: auction, declarer and dummy, play, claims, scoring, card
   record. Testable from the SQL editor. Then the online page for four
people. Until bots exist a timed-out seat gets Whist's dumb auto-move.
   Done Dec 2026: server and online page (HANDOFF §18).
4. The rule table and bid explainer, from the house rules above. Done
   Dec 2026 (HANDOFF §18 Bidding).
5. Bridge bots, Easy to Hard, then the Bot lab. The practice table gains
you plus three bots. Done Dec 2026 (HANDOFF §18 Bots). Hard is
sampling plus an exact ending on the main thread; the full
double-dummy solver moves to post-deal review.
6. Bots at online tables, taking over timed-out seats. The runner is
   shared with Whist (§13). Done Dec 2026 (HANDOFF §18 Online bots): a
   timed-out person gets a Medium stand-in for that turn.
7. Bridge Hall of Fame. Done Dec 2026 (HANDOFF §18 Hall of Fame):
   people only, Elo adjusted for partner, pair records.
8. Done Dec 2026 (HANDOFF §18 Course), ten parts, one deal each.
   Beginners' course, in parts: scripted deals on the practice table
   (fixed decks, as the Bot lab's same deals), each part a few hands
   with prompts and the rule table's explanations. Draft order: cards
   and tricks; trumps and no-trumps; dummy and declarer; counting
   points; opening; responding; the phony club; game and scoring;
   competing; slams and RKCB.

## Rules
- Bridge never shares game storage with Whist, as Twist doesn't (§0.3).
- The server stays the referee. Dummy's hand leaves the server only
  after the opening lead.
- Every schema change lands in HANDOFF §3. Bridge gets its own section.

## Done when
- Every decision above is settled and recorded in HANDOFF.
- Phases 1-7 have landed, or the ones left are moved to HANDOFF §13.
- You've given the git rm command for this brief, for the Zed terminal.
