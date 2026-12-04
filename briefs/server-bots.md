# Server bots brief: bots at online tables, and Solo on the server

Decisions settled and phases 1-3 built Dec 2026 (HANDOFF §17, Server
bots). Open a new session with: "Read briefs/server-bots.md and HANDOFF
§17. Build phase 4, then 5." Settled: 1a (hand copy), 2a, 3a, 5 and 6 as
recommended, 7 and 8 as recommended. Decision 4 changed: Solo goes
entirely; its games become ordinary online games with bots, left out of
ratings like any other (3a), so cw_solo_games and soloElo retire too.

## Goal
Bots think on the server, not the phone. That lets them sit at online
tables (Bridge needs this too) and lets Solo ratings go public. Practice
and the Bot lab stay on the phone.

## Read first
- CLAUDE.md: read-only mode, the bolitho diff format, the composite.
- HANDOFF §0, §3, §13, §16 (Online Play) and §17 (Bots, Practice & Solo).
- briefs/bridge.md, "Bots at online tables": Bridge needs bots to fill
  empty seats and take over timed-out ones, using the runner built here.

## Where things stand (checked Dec 2026)
- Bot engine (BOT_VERSION 5): index.html from BOT_CFG down to botPlay,
  plus roundScore. Pure functions on 0-51 cards. Input is prKnow's object;
  output is a bid, a trump code or a card. No DOM, no state.
- The server can already move for any seat: cw_ol__bid, cw_ol__trumps and
  cw_ol__play (p_id, p_seat, move, p_auto). cw_ol__tick uses them for
  timeouts. The internal cw_ol__* functions have no anon grant.
- cw_ol__turn sets each deadline from settings turnMs / awayMs.
- The clock only runs while someone polls cw_ol_state. There is no cron.
- Extensions: no plv8, so JavaScript can't run inside Postgres. pg_net
  (lets the database make web requests) and pg_cron are available but
  not enabled.
- Data: cw_online_games and cw_solo_games are both empty and no table is
  live. Nothing needs migrating, so Solo's shape can change freely.

## Shape
- Runner: one Supabase Edge Function, cw-bot (Deno). It runs the engine
  unchanged.
- What a bot sees: a new cw_ol__know(p_id, p_seat) builds prKnow's object
  on the server, plus the table version. It returns the bot's own hand and
  public facts, so the function never reads another hand. Granted to
  service_role only.
- Moves: cw_ol_bot_move(p_code, p_version, p_seat, p_move), service_role
  only. It locks the table, checks that the turn is p_seat's, that the
  seat is a bot and that the version still matches, then calls cw_ol__bid,
  cw_ol__trumps or cw_ol__play. If the version is stale it does nothing,
  so duplicate pings are harmless.
- Bot seats: new column cw_ol_seats.bot jsonb {level, persona, v}, null
  for people. token_hash and device are null. The host adds and removes
  bots in the lobby (cw_ol_add_bot, cw_ol_drop_bot, each checking the host
  token). Name, persona and drink are chosen as prSeat does today.
- Bot clock: botMs (about 10s) is stamped into settings, and cw_ol__turn
  uses it for bot seats. If cw-bot fails, tick's automatic move covers it.
- On error, cw-bot plays the safe move, as prBotMove does.
- Pace: 0.65-1.3s between moves, 2s after a trick, as prKick does.

## Open decisions [recommendation]
1. Engine source. (a) Copy the engine into the function by hand on every
   BOT_VERSION bump. (b) The function fetches index.html from Pages at cold
   start, cuts out the engine between marker comments and builds it with
   new Function. Deploying would then stay "push to main", and the Bot
   lab's tuning would reach the server with no copying. [b, if the Edge
   runtime allows new Function; phase 1 checks this. The function refuses
   a cut it can't read BOT_VERSION from. Otherwise a.]
2. Trigger. (a) The page pings: a polling phone that sees a bot's turn
   calls cw-bot once its hold animation ends. cw-bot is open to anyone
   but does nothing unless a bot is due. (b) pg_net: cw_ol__turn calls
   cw-bot whenever the next seat is a bot. Needs pg_net enabled and a
   shared secret in Vault. (c) pg_cron every few seconds. [a: no new
   extension or secret, it fits "someone must poll", and pacing stays in
   the page next to olHold. Move to b only if delays or stalled all-bot
   tables show up.]
3. Ratings for online games with a bot. (a) Leave them out of online Elo
   and the Hall of Fame. (b) Rate bots as fixed opponents at SOLO_BOT_ELO.
   (c) Rate bots as players. [a at first: add cw_online_games.bots and
   filter those games out on load. Solo keeps b.]
4. Solo on the server. Solo becomes a private online table, you plus
   bots, refereed by §16 with moves from cw-bot. That retires
   cw_solo_start, cw_solo_round, cw_solo_quit, cw_solo__close,
   cw_solo__sweep, cw_solo__deck, soloNext, soloSave and the cw_solo
   localStorage resume; resuming goes through the cw_online seat token
   instead. Solo ratings can then go public. [Yes. Keep cw_solo_games as
   Solo's store so it stays apart from online stats: cw_ol__close writes
   there for a Solo table. No turn timer for the human; the 6-hour sweep
   still forfeits an abandoned game.]
5. Timed-out people: keep the deliberately dumb automatic move, or let an
   Easy bot play the away seat. [Keep it for Whist. Build the hook so tick
   can hand over to cw-bot later; Bridge needs that.]
6. Who adds bots. [The host only, in the lobby, at public or private
   tables.]
7. Where the function's code lives: the repo
   (whist/supabase/functions/cw-bot/index.ts) or the Supabase dashboard
   only. [The repo, so bolitho can diff it. It holds no secret: the
   service-role key comes from the function's own settings. Amend §0.1
   and §2 to say so.]
8. Deploy surface: the dashboard's Edge Functions editor, or the Supabase
   command-line tool on the Mac. [The dashboard at first; the command-line
   tool if the function changes often, which 1b makes rare.]

## Phases
1. Spike: deploy a cw-bot that returns BOT_VERSION. Under 1b it also
   fetches and builds the engine. Call it from the browser console.
2. Server: the bot column, botMs in cw_ol__turn, cw_ol__know,
   cw_ol_bot_move, cw_ol_add_bot and cw_ol_drop_bot, and a 'bot' event.
   Test from the SQL editor plus a manual cw-bot call.
3. Function: cw_ol__know, then the engine, then cw_ol_bot_move, with the
   safe move on any error.
4. Page: Add bot in the lobby (level, persona), the bot badge and rating
   card at the table (olCardsHTML already reads p.bot), the ping after
   olHold, and the stats filter.
5. Solo moves onto the server (decision 4), and the Solo paths of the
   phone referee are removed.
6. HANDOFF: §3 schema, §16, §17, §13, and §0.4 (Solo is no longer "in
   between").

## Rules
- The server stays the referee. A bot sees only what cw_ol__know returns.
- The service-role key lives only in the function's settings: never in
  the page, the repo or a command.
- Bot moves are saved with auto false and a bot flag, so timing stats can
  skip them.
- Practice and the Bot lab are unchanged and keep working offline.
- Admin only, like the rest of Online (§14).

## Estimate
About three sessions. One for the server and the function, one for the
page with bots playing online end to end, one for moving Solo. Porting
the engine is the small part; the trigger, ratings and the Solo move are
the real work.

## Done when
- The decisions above are settled and recorded in HANDOFF.
- Phases 1-6 have landed, or what's left has moved to HANDOFF §13.
- You've been given the git rm command for this brief, for the Zed
  terminal.
