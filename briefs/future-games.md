# Future games brief: Black Maria, President, Shithead, Cribbage, Last Orders

Black Maria phase 2 (Practice with bots, admin only) built Dec 2026:
HANDOFF §23. Cribbage phases 2–4 too (Practice, the server and online
bots, every option included; saved, not rated): HANDOFF §26.
President phases 1–2 (HANDOFF §28) and Shithead phases 1–2 for 2–5
players (HANDOFF §29) built Dec 2026, admin only. Black Maria, President,
Shithead and Last Orders phases 3–4 built Dec 2026 on one server referee
that runs the page's own rules and bots (HANDOFF §30); saved, not rated.
Next: phase 5, Hall of Fame and Elo for all five, then opening them to
players. Open a new session with: "Read briefs/future-games.md and HANDOFF
§0, §3, §10 and §30."

None of these games is in the game for players yet. Each goes in admin
mode only (§14), in the Bridge panel on the On phones tab, until it
opens. When they open they go in on the Whist / Bridge switch's Bridge
side, and that side is renamed Other games (shared decisions 4 and 6).

## Goal
More playable games on the On phones tab (online tables, Practice with
bots), built the way Bridge was (§18): the server deals and referees,
the page draws a view, a local referee runs Practice with the same view
shape. Rummy is out of scope.

## Read first
- CLAUDE.md: read-only mode, the bolitho diff format, the composite.
- HANDOFF §0 (invariant 9, duels), §3, §10, §16 (Online Play), §17 (Bots &
  Practice), §18 (Bridge, the model for a second game), §21 (suit order).
- HANDOFF §16 Six-suit tables: the drink-suit pips and the 78-card deck.

## Where things stand (checked Dec 2026)
- A second game already exists: Bridge is a cw_ol_tables row with game
  'bridge', its own cw_br_* functions, its own cw_bridge_games table and
  its own Hall of Fame. Lobby, codes, seat tokens, polling, version,
  clocks, away seats, Rejoin and the events log are shared (§16).
- Practice: ol.local holds a local referee whose view matches
  cw_ol_state's, so the online table draws it (prBegin, prKick, brKick).
- Card play is one card at a time: ol.sel holds a single card, and
  olLegal is follow-suit only. olTop finds a trick's winner with an
  optional trump suit.
- prDeck and startCap assume 52 cards in four suits.
- Online seats go up to 7. Online Twist isn't built (§13), so every
  drinks idea below waits on it.
- Invariant 9: 2-player games stay out of every rating, stat, record and
  unlock.

## Shared decisions [recommendation]
1. 2-player games. Settled Dec 2026: a game built for two gets its own
   2-player Elo and Hall of Fame, apart from the same game at 3+ and from
   Whist and Twist duels, which stay out. Recorded in §0, invariant 9.
2. Storage. [One games table per game, as cw_bridge_games: cw_bm_games,
   cw_pd_games, cw_sh_games, cw_cb_games, cw_lo_games. Never mixed into
   cw_online_games.] Settled Dec 2026: ratings and Hall of Fame come
   later and are backdated, so each table stores from its first game:
   per seat name, device and bot level (null for a person); places and
   totals; the house options; status done, abandoned or drawn; forfeits
   and timeouts; started and finished times; the full round record; and a
   rules version, so a later rule change never rescores old games.
3. Prefixes. Page and server names per game: bm (Black Maria), pd
   (President; pr is Practice), sh (Shithead), cb (Cribbage), lo (Last
   Orders). Server functions cw_<prefix>_*.
4. Home page. Settled Dec 2026: the On phones tab's Whist / Bridge switch
   stays two-way, and Bridge is renamed Other games. That side holds
   Bridge and every game here, picked inside it [a segGrp row while
   there are four or fewer games, a grid of tiles after that].
5. Ratings. [Finishing order feeds the existing multi-player Elo shape
   for Black Maria, President and Shithead; each game rated on its own.]
6. Access. Settled Dec 2026: admin mode only (§14) for each game, a fold
   in the Bridge panel, until its bots and Hall of Fame land; then
   everyone, on Other games (decision 4).

## Shared building blocks (build once, first use wins)
- Choose-cards screen: pick k cards and confirm. Black Maria's pass (3),
  President's exchange (1 or 2), Shithead's face-up swap, Cribbage's
  discard to the crib (1 or 2).
- Multi-card play: select several cards of one rank and play them as one
  move. President, Shithead. ol.sel becomes a set for these games only.
- Pile view: a growing pile on the felt instead of a trick, cleared by a
  sweep. President, Shithead.
- Game picker and per-game host form rows (segGrp), and per-game
  Practice fold.

## Game 1: Black Maria (phase 2 built, admin only; HANDOFF §23)
Rules (settled Dec 2026):
- 3–5 players, 10 cards each, five rounds. Only the top 10 × players
  cards are dealt, lowest out first by rank, then ♣ ♦ ♥ ♠: 4 players the
  top 40 (2s, 3s, 4s out); 5 players 50 (2♣ 2♦ out); 3 players 30 (2s to
  6s, 7♣ 7♦ out). 6+ players can't get 10 cards each: not offered.
- Pass 3 before every round. 3 and 4 players: left, right, left, right,
  left. 5 players: left, right, 2 left, 2 right, left. Never across: at 4
  players that is a straight swap with one opponent.
- Trumps by round: ♣ ♦ ♥ ♠, then no trumps. Left of the dealer leads
  anything; follow suit; highest trump, else highest of the suit led.
- Penalties: each ♥ 1, K♠ 10, A♠ 10, Q♠ 13 (43 a round at 4 players, 45
  at 5, 41 at 3). Lowest total after five rounds wins; ties share.
Bots: no taught strategy (no voiding with the pass, no ducking rules).
Flat Monte Carlo: every option, a card or each of the 120 possible
3-card passes, is played out over sampled deals with every seat playing
random legal cards; the bot keeps the one that costs it least. Levels
differ only in samples. The lab decides later whether a rollout policy
earns its place, as §17 did for Whist.
Left: server (phase 3), online bots (4), Hall of Fame and Elo (5), a Bot
lab, the Hearts option, Twist (a penalty card taken is a drink).
Hearts scoring option (later): Q♠ 13 only (26 a hand), pass left,
right, across, hold in turn (4 players), 2♣ (or the lowest club) leads,
no hearts led until broken, no penalty card on the first trick, shoot
the moon. Needs hooks in olLegal for the lead and first-trick rules.

## Game 2: President (phases 1–2 built, admin only; HANDOFF §28)
Rules (house default):
- 4–7 players, all 52 cards dealt (some hold one more). Rank 3 low to 2
  high, suits don't matter.
- The leader plays a single, pair, triple or four of a kind. Each next
  player plays the same number of a higher rank or passes. A pass holds
  until the pile clears. When everyone else passes, the pile clears and
  the last player to play leads.
- Finishing order gives titles: President, Vice-President, citizens,
  Vice-Scum, Scum.
- From the second hand: Scum gives their 2 best cards to the President,
  who gives back any 2; Vice-Scum and Vice-President swap 1. Scum leads.
- Places score points each hand (n−1 for first down to 0 for last); a
  game is a set number of hands chosen at the host form.
Settled Dec 2026 at the recommendations: a pass holds until the pile
clears, no revolution on a four of a kind (a later option), 2s don't clear
the pile.
Reuses: the table, seats, clocks. New: multi-card play, the pile, Pass,
titles on seat chips, the exchange (choose-cards screen).
Bots: rule-based (keep 2s and sets, shed low singles early) is strong
enough for Hard.
Later: Twist, where Scum drinks.

## Game 3: Shithead (phases 1–2 built for 2–5 players, admin only; HANDOFF §29)
Rules (house default):
- 2–5 players on 52 cards; 6–7 on the 78-card six-suit drinks deck
  (HANDOFF §16 Six-suit tables; each card unique, no double deck).
- Each player gets 3 face down, 3 face up on them, 3 in hand. Before
  play anyone may swap hand cards with their face-up cards.
- Play the same rank or higher than the top of the pile, any number of
  one rank at once; draw back to 3 while the deck lasts. Can't play: pick
  up the whole pile.
- 2 resets (plays on anything); 10 burns the pile and you go again; four
  of a kind on top burns it.
- Hand empty and deck gone: play your face-up cards, then face-down ones
  blind (a blind card that can't go picks up the pile).
- The last player holding cards is the Shithead. One deal is a game.
Open: the 7 rule (next must play 7 or lower) [off by default, host
option]; the 8 skip [off]; the name on screen, given the public repo
[Shithead: it's what people call it].
Reuses: everything President builds (multi-card play, pile, Pass
replaced by Pick up). New: the face-up and face-down row in front of
each seat, blind plays, burns.
Bots: rule-based; hold 2s and 10s, set strong face-up cards at the swap.
Stats: losses as Shithead are the headline stat.

## Game 4: Cribbage (phases 2–4 built, admin only; HANDOFF §26)
Rules (house default): 2 players (6 cards, discard 2), 3 (5 cards,
discard 1, one card from the deck to the crib), 4 in pairs with
partners opposite (5 cards, discard 1). Cut the starter (his heels, 2
to the dealer for a jack). Pegging to 31: fifteen 2, thirty-one 2, pair
2, pair royal 6, double pair royal 12, go 1, last card 1, and runs in
any order with double runs: when a card is played, every run of 3 or
more among the count's trailing cards that includes it scores, repeated
ranks making extra runs as in the show. A pair still scores only when
its cards are played back to back, so 3,4,4,5 pegs 2 then 6 and 3,4,5,4
pegs 3 then 3. Standard rules have no double runs in pegging; this is
the one house change in the default. Show, left of the dealer
first: fifteens, pairs, runs, flush (4, or 5 with the starter; the crib
only on 5), nobs 1. First to 121. The first deal goes to the lowest
cut, ace low; his heels is also called spurs.
Multi-crib (host option, 3 and 4 players): everyone gets 6 cards, keeps
4 and discards 2.
- 3 players: two cribs, one owned by each non-dealer. Everyone discards
  one card to each crib, and each crib takes one card from the deck to
  make 4. The dealer owns none and discards only to opponents' cribs;
  pegging last makes up for it.
- 4 players (combination cribs): two cribs, one per partnership, and
  partners throw both their discards into the same crib. On odd deals
  each partnership fills its own crib, on even deals the opponents'.
  Partners can't confer, so building a crib together is blind
  teamwork (one throws a 5, hoping the other throws a ten-card); a
  hostile crib is two players ducking together.
- Cribs are shown after every hand, in seat order from the dealer's left.
- Later: a three-deal cycle of pairings (with your partner, with the
  opponent on your left, with the opponent on your right). Easy for the
  referee, hard at a real table.
Flush options (host options, any player count, independent):
- Long flush: a 5-card flush scores 8, not 5.
- Starter flush: 3 in hand (or crib) plus a matching starter is a
  4-card flush and scores 4.
Pegging flushes (host option, any player count): 4 or more cards of one
suit played back to back in the count score one a card, rescored as the
flush grows, as runs are.
Competitive crib (host option, called muggins elsewhere): auto-count is
off; at the show the owner
claims a number for their hand or crib. The other players then get a
short window, on the clock, to claim points missed; in 3-player anyone
may claim and the first correct claim takes them. The referee checks
every claim: an overclaim, or a wrong counter-claim, pegs the true count
minus the excess, never below 0. Pegging stays auto-counted; claims in
pegging are Later (the window would stall every card).
House: one host switch turns on competitive crib, both flush options
and pegging flushes together; each can still be set apart.
The show reveal: once claims settle, the hand and starter move into
formations one score at a time, each with its points: fifteens, pairs,
runs, flushes, nobs. Points a counter-claim took are marked with the
claimer's seat.
Open: 61 short game [host option], skunk [shown on the done screen, no
bonus], the overclaim penalty [true count minus the excess], game length
with options on [121; check points per deal in the lab first], ratings
[two ladders, the default and the full House set; any mix unrated; options
stored on the game row].
Reuses: seats, clocks, play-a-card motion. New: the choose-cards discard
(to the cribs the multi-crib rules name), a running count on the felt
with Go, the claim pad and counter-claim window, the formation reveal, a
peg board.
Scoring core as pure functions with a check script like
tools/bridgetest.mjs (hand-checked hands: 29, 28, 24, a flush, nobs,
plus pegging double runs, and a starter flush, a long flush and pegging
flushes with the options on).
Bots: the discard by brute force (15 choices × 46 starters; 30 in
3-player multi-crib, which card to which crib; the 4-player throw needs
a crib estimate for a friendly pair, a partner's unseen pair alongside,
and a hostile pair); pegging by rules. Cheap and strong. Under competitive crib,
Hard bots claim exactly and take every missed point; Easy bots
sometimes undercount their own and don't counter-claim.
Stats: shared decision 1.
Built (phase 2, Dec 2026): every rule and option above, in Practice.
Settled there: 61 is a Game switch; skunks show on the done screen with no
bonus; an overclaim pegs the true count less the excess. A counter-claim
names the full count; one under it pegs what it claims and leaves the rest
open.
Built (phases 3–4, Dec 2026): the server (a SQL referee holding the whole
game as jsonb, one clock a step), online tables with bots through cw-bot,
and every online game saved to cw_cb_games with each deal's throws, cribs,
starter, pegging and claims, so ratings can be backdated. Left: Hall of
Fame and Elo (5), Watch and Open tables listing, a Bot lab, claims in
pegging, the three-deal pairing cycle, Twist.

## Game 5: Last Orders (phase 2 built for the base game and Expert, admin only; HANDOFF §27)
Components
Main deck: 54 cards in six colours, each colour numbered 1–9.
9 objective markers (tokens, coins or anything similar), laid in a row between the players.
Goal

You win as soon as you control three markers next to each other or any five markers.

Setup

Put the 9 markers in a line between the players. Shuffle the main deck and deal 6 cards to each player. Pick a starting player any way you like.

Your turn
Play one card. It goes face-up on your side of any marker that hasn't been claimed. It can't be moved after that. Each side of a marker holds at most three cards. Overlap your cards so that every formation stays visible.
Claim markers (optional). You can claim as many markers as qualify.
Draw one card. Once the deck is empty, keep playing without drawing.
Formations (strongest first)
Straight flush: three consecutive numbers in one colour.
Triple: three cards with the same number.
Flush: three cards of one colour.
Straight: three consecutive numbers in any colours.
High total: any three cards.

Tie-breaks: For straights, the order the cards were played in doesn't matter. When both formations are the same type, the higher total wins. If the totals are also equal, the player who finished their three cards first wins.

Claiming a marker
Normal claim: once both sides of a marker have three cards, the stronger formation claims it.
Early claim: you can claim before your opponent has finished their side if the cards already face-up on the table prove that nothing they could play would beat you. You can't use cards in anyone's hand as part of the proof.
After a claim: move the marker to your side. Nobody can add cards to that marker from then on.
Match play (optional)

Agree on a number of rounds before you start. Each round's winner gets 5 points, and the loser gets 1 point for every marker they hold. The highest total at the end wins.
Built (phase 2, Dec 2026): the base game, match play and Expert claims (a marker can only be claimed at the start of your turn), in Practice against one bot. Left: a check script, the lab, server (3), online bots (4), Hall of Fame and Elo (5), Twist.


## Phases (per game, as Bridge's)
1. Rules core as pure functions, plus a check script under tools/.
2. Practice: the local referee in ol.local, hot seat and rule-based bots.
3. Server: cw_<prefix>_create / _start / moves, sharing cw_ol_join,
   cw_ol_leave, cw_ol_state polling and the events log. Schema in §3.
4. Online bots through cw-bot.
5. Hall of Fame and Elo per shared decisions 1 and 5.
6. HANDOFF: a section per game, §3 schema, §16 picker, §0 if decision 1
amends invariant 9.

## Rules
- Whist, Twist, Bridge and Real cards behave exactly as today.
- The server stays the referee online; a hand leaves the server only in
  its owner's view (face-down cards included, until revealed).
- Each game's results live in its own table and never reach Whist's
  stats.
- The repo is public: nothing but the anon key in the file.

## Estimate
Black Maria about three sessions (the trick table carries it). President
and Shithead about four together, President first. Cribbage about four.
Last Orders about four, plus playtesting. Bots and a Hall of Fame add a
session or two per game.

## Done when
- The shared decisions are settled and recorded in HANDOFF.
- Each game has landed through phase 6 or moved to its own brief, and
  what's left is in HANDOFF §13.
- You've been given the git rm command for this brief, for the Zed
  terminal.
