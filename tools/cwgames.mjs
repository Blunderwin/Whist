// cw-games' engine (§30 Card game server): copies index.html's Black Maria, President, Shithead and Last Orders referees, views and bots, by name,
// into supabase/functions/cw-games/index.ts between its games engine markers, after playing all-bot games of each through the copy as the server
// does: a JSON round trip between moves, every seat's view drawn, a timed-out safe move now and then. Writes nothing if a game fails or a bot falls
// back. Node 18+ on the Mac. Run after any change to those functions, then redeploy cw-games.
// node tools/cwgames.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto, createHash } from "node:crypto";
import { grab, readPage } from "./labengine.mjs";

const NAMES = ["gmT", "OL_RANKS", "olRank", "olTop", "bShuffle",
  "BM_TR", "BM_PASS", "BM_LV", "bmPts", "bmCards", "bmDeck", "bmTo", "bmLegal", "bmNew", "bmDeal", "bmPass", "bmPlay", "bmAct", "bmView", "bmSee", "bmSample",
  "bmRoll", "bmBotPlay", "bmBotPass", "bmBotMove",
  "PD_RANKS", "PD_SUITS", "pdRank", "pdRw", "pdCards", "pdSort", "pdBest", "pdTitle", "pdDeck", "pdGroups", "pdCheck", "pdNew", "pdDeal", "pdGive", "pdPlay",
  "pdPass", "pdNext", "pdClear", "pdEnd", "pdAct", "pdView", "pdBotGive", "pdBotPlay", "pdDue", "pdBotMove",
  "SH_K", "shRank", "shVal", "shSort", "shTop", "shGoes", "shCheck", "shGroups", "shNew", "shSwap", "shReady", "shSrc", "shFrom", "shCan", "shNext", "shOut",
  "shLay", "shPlay", "shTake", "shPick", "shFlip", "shAct", "shView", "shBotSwaps", "shBotPlay", "shDue", "shBotMove",
  "LO_COL", "LO_ALL", "loNum", "loTop", "loOnTable", "loVal", "loBest", "loPool", "loCanClaim", "loWon", "loEnd", "loClaims", "loCanPlay", "loMoves", "loNew",
  "loDeal", "loPlay", "loNext", "loNextRound", "loAtLeast", "loEst", "loOdds", "loWinsWith", "loBotPick", "loBotMove", "loAct", "loView"];

// Runs inside cw-games: each game's adapter. due: seats owing a move; bot: the bot seat to move or -1; auto: a timed-out person's safe move;
// sim: a phase every seat plays at once; ms: the settings key of the move clock; until/timed: an automatic step and its time; rec: what is saved.
const GM_SERVER = `
const gmTot = (R, n)=> Array.from({length:n}, (_, s)=> R.reduce((a, r)=> a + r.pts[s], 0));
const gmPlaces = (tot, low)=> tot.map(x=> 1 + tot.filter(y=> low ? y < x : y > x).length);
function gmRec(tot, low, record){ const places = gmPlaces(tot, low); return { totals:tot, places, winners:places.map((p, s)=> p===1 ? s : -1).filter(s=> s >= 0), record }; }
const GAMES = {
  blackmaria:{ min:3, max:5,
    make:(P, o)=> bmNew(P), act:(M, s, fn, a)=> bmAct(M, fn, a, s), view:(M, s)=> bmView(M, s),
    due:M=> M.status!=="play" ? [] : M.phase==="pass" ? M.cur.passes.map((p, s)=> p ? -1 : s).filter(s=> s >= 0) : [M.turn],
    bot:M=> M.status!=="play" ? -1 : M.phase==="pass" ? M.cur.passes.findIndex((p, s)=> !p && !!M.players[s].bot) : M.players[M.turn].bot ? M.turn : -1,
    botMove:M=> bmBotMove(M),
    auto:(M, s)=>{ if(M.phase==="pass") bmPass(M, s, M.cur.hands[s].slice(0, BM_K)); else bmPlay(M, s, bmLegal(M.cur.hands[s], M.trick)[0]); },
    sim:M=> M.phase==="pass", ms:M=> M.phase==="pass" ? "swapMs" : "playMs",
    step:M=> [M.roundIdx, M.phase, M.trickNo, M.trick.length].join("."), round:M=> M.roundIdx,
    rec:M=> ({ startDealer:M.startDealer, ...gmRec(gmTot(M.rounds, M.n), true, M.rounds) }) },
  president:{ min:3, max:7,
    make:(P, o)=> pdNew(P, [3, 5, 10].includes(o.hands) ? o.hands : 5), act:(M, s, fn, a)=> pdAct(M, fn, a, s), view:(M, s)=> pdView(M, s),
    due:M=> M.status!=="play" ? [] : M.phase==="swap" ? M.cur.swaps.filter(w=> !w.auto && !w.cs).map(w=> w.from) : [M.turn],
    bot:M=> M.status!=="play" ? -1 : pdDue(M), botMove:M=> pdBotMove(M),
    auto:(M, s)=>{
      const c = M.cur;
      if(M.phase==="swap"){ const w = c.swaps.find(x=> !x.auto && !x.cs && x.from===s); if(w) pdGive(M, s, pdSort(c.hands[s]).slice(0, w.k)); }
      else if(c.pile.length) pdPass(M, s);
      else pdPlay(M, s, pdSort(c.hands[s]).slice(0, 1));
    },
    sim:M=> M.phase==="swap", ms:M=> M.phase==="swap" ? "swapMs" : "playMs",
    step:M=> [M.roundIdx, M.phase, M.trickNo, M.trick.length, M.turn].join("."), round:M=> M.roundIdx,
    rec:M=> ({ startDealer:M.startDealer, ...gmRec(gmTot(M.rounds, M.n), false, M.rounds) }) },
  shithead:{ min:2, max:5,
    make:(P, o)=> shNew(P), act:(M, s, fn, a)=> shAct(M, fn, a, s), view:(M, s)=> shView(M, s),
    due:M=> M.status!=="play" ? [] : M.phase==="swap" ? M.ready.map((r, s)=> r ? -1 : s).filter(s=> s >= 0) : [M.turn],
    bot:M=> shDue(M), botMove:M=> shBotMove(M),
    auto:(M, s)=>{
      if(M.phase==="swap") return shReady(M, s);
      if(shSrc(M, s)==="down") return shFlip(M, s, 0);
      const top = shTop(M.trick), c = shSort(shFrom(M, s)).find(x=> shGoes(top, x));
      if(c) shPlay(M, s, [c]); else shPick(M, s);
    },
    sim:M=> M.phase==="swap", ms:M=> M.phase==="swap" ? "swapMs" : "playMs",
    step:M=> [M.phase, M.trickNo, M.trick.length, M.turn, M.plays].join("."), round:M=> 0,
    rec:M=> ({ startDealer:M.dealer, totals:null, places:M.players.map((_, s)=> M.out.indexOf(s) + 1), winners:M.out.length ? [M.out[0]] : [],
      record:{ order:M.out, shithead:M.shithead, burns:M.burns, plays:M.plays, dealt:M.dealt || null, log:M.log || [] } }) },
  lastorders:{ min:2, max:2,
    make:(P, o)=> loNew(P, o), act:(M, s, fn, a)=> loAct(M, fn, a, s), view:(M, s)=> loView(M, s),
    due:M=> M.status==="play" && M.winner==null ? [M.turn] : [],
    bot:M=> M.status==="play" && M.winner==null && M.players[M.turn].bot ? M.turn : -1, botMove:M=> loBotMove(M),
    auto:(M, s)=>{ const m = loMoves(M, s)[0]; if(m) loPlay(M, s, m.c, m.m); },
    until:M=> M.status==="play" && M.winner!=null ? (M.nextAt ||= Date.now() + 9000) : null,
    timed:M=>{ M.nextAt = null; loNextRound(M); },
    sim:M=> false, ms:M=> "playMs",
    step:M=> [M.round, M.moveNo, M.winner].join("."), round:M=> M.round,
    rec:M=> ({ startDealer:M.first, ...gmRec(M.scores.slice(), false, { expert:M.expert, rounds:M.rounds, results:M.results, hist:M.hist || [] }) }) },
};`;

const html = readPage();
const START = "// >>> games engine", END = "// <<< games engine";
const src = NAMES.map(x=> grab(html, x)).join("\n"), BV = createHash("sha256").update(src).digest("hex").slice(0, 8);
const block = `${START}: written by tools/cwgames.mjs from index.html; don't edit by hand.\nconst GM = (()=>{\n${src}\n${GM_SERVER}\nreturn { GAMES, BV:"${BV}" };\n})();\n`;

const warns = [];
const con = { ...console, warn:(...a)=>{ warns.push(a.map(String).join(" ")); } };
const E = new Function("crypto", "console", `${block}\nreturn GM;`)(webcrypto, con);
const rt = x=> JSON.parse(JSON.stringify(x));
const PLAN = { blackmaria:[[3, {}], [4, {}], [5, {}]], president:[[3, { hands:3 }], [4, { hands:3 }], [7, { hands:3 }]], shithead:[[2, {}], [3, {}], [5, {}]],
  lastorders:[[2, { rounds:3 }], [2, { expert:true, rounds:1 }]] };
const slow = {};
let games = 0;
for(const [g, G] of Object.entries(E.GAMES)){
  slow[g] = 0;
  for(const [n, o] of PLAN[g]) for(const lv of ["easy", "medium", "hard"]){
    let M = G.make(Array.from({length:n}, (_, i)=> ({ name:"Bot " + i, drink:null, bot:{ level:lv, persona:"gambler" } })), o);
    for(let k = 0; M.status==="play"; k++){
      if(k > 20000) throw new Error(`${g} ${lv} at ${n}: the game didn't finish`);
      M = rt(M);
      for(let s=0;s<n;s++) rt(G.view(M, s));
      rt(G.rec(M)); G.step(M);
      const until = G.until ? G.until(M) : null, due = G.due(M);
      if(until!=null){ if(k % 2) G.act(M, 0, "lo_next", {}); else G.timed(M); continue; }
      if(!due.length) throw new Error(`${g} ${lv} at ${n}: nobody to move`);
      if(k % 7===3){
        if(g==="lastorders"){ const m = E.GAMES.lastorders && loPick(M, due[0]); G.act(M, due[0], "lo_play", { p_card:m.c, p_m:String(m.m) }); }
        else G.auto(M, due[0]);
        continue;
      }
      if(G.bot(M) < 0) throw new Error(`${g} ${lv} at ${n}: a seat is due but no bot found`);
      const t0 = performance.now();
      G.botMove(M);
      slow[g] = Math.max(slow[g], performance.now() - t0);
    }
    rt(G.rec(M)); rt(G.view(M, 0));
    games++;
  }
}
function loPick(M, s){
  for(const c of M.hands[s]) for(let m=0;m<M.mk.length;m++){ const k = M.mk[m]; if(k.owner==null && k.side[s].length < 3) return { c, m }; }
  throw new Error("Last Orders: no move for the seat on turn");
}
if(warns.length) throw new Error(`${warns.length} bot moves fell back to safe play, first: ${warns[0]}`);
const file = new URL("../supabase/functions/cw-games/index.ts", import.meta.url), ts = readFileSync(file, "utf8");
const a = ts.indexOf(START), b = ts.indexOf(END);
if(a < 0 || b < a) throw new Error("cw-games/index.ts has no games engine markers");
writeFileSync(file, ts.slice(0, a) + block + ts.slice(b));
console.log(`cw-games' engine written: ${NAMES.length} definitions, ${games} all-bot games through the copy. Slowest bot move: ${Object.entries(slow).map(([k, v])=> `${k} ${v.toFixed(0)}ms`).join(", ")}. Cap 2000ms. Engine ${BV}. Redeploy cw-games.`);
