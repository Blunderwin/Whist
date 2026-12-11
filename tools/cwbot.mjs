// cw-bot's engines (§17 Server bots, §18 Online bots, §26 Bots): copies index.html's Whist bot engine, its Bridge bidding, referee and bot
// functions, and its Cribbage bot functions, by name, into supabase/functions/cw-bot/index.ts between their engine markers, after playing a
// Whist game at each level, Bridge deals from what cw_br__know sends and Cribbage games from what cw_cb__know sends, all through the copies.
// Writes nothing if a move fails. Node 18+ on the Mac. Run after any bot engine, BOT_CFG, br* or cbBot* change, then redeploy cw-bot.
// node tools/cwbot.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { engineSource } from "./labengine.mjs";

const WHIST = ["OL_RANKS", "roundScore", "bidOrder", "highestBidder", "BOT_VERSION", "BOT_CFG", "BOT_PERSONAS", "BS", "bcInt", "bcStr", "bSuit", "bRank",
  "B_EXACT", "B_MADE", "B_STATS", "B_EST2", "B_EST3", "B_CALL", "bFeat", "bEst2", "bFeat3", "bEst3", "bCallF", "bCallP", "bShuffle", "bBeats", "bLegal", "bPolicy", "bPick", "bRollout", "bFoil", "bFoilC", "bRoll4", "bPick4", "bRand4", "bExact",
  "bSolo", "bOut", "bTry", "bEst", "bBestTrump", "bChoose", "bUtil", "bDeal", "bSample", "bWeight", "bCfg", "botBid", "botTrumps", "botPlay"];

const NAMES = ["OL_SUIT4", "BR_NAMES", "brIsBid", "brRankOf", "brStrainHTML", "brCallHTML", "brLastBid", "brCalls", "BR_HCP", "brEval", "brSup", "brKeys",
  "brLen", "brUp", "brLegal", "brCheap", "brQStep", "brOpenIs", "brNat1", "brS2", "brPre", "brB1", "brBGen", "brRkEnd", "brNewSuits", "brLongest", "brFitLow",
  "brNewG", "brShown", "brCtx", "brRk", "brMissing", "brDown", "brFits", "brSuitToShow", "BR_RULES", "brWhen", "brCallsOf", "brOwner", "brMemo", "brExplain",
  "brBook", "brShowsHTML", "brWhyHTML", "brTrickPts", "brUnder", "brParts", "brDealScore", "brHonours", "brChicagoVul", "brVul", "brSheet",
  "OL_RANKS", "olRank", "BS", "prDeck", "prMs", "olTop", "brNew", "brDeal", "brCall", "brPlay", "brEnd",
  "BR_BOT", "brKnow", "brPolicy", "brBotCall", "brBotCard", "BR_DBL", "brSample", "brWeight", "brRoll", "brDD", "brDDAfter", "brSearchGen", "brSearch",
  "bShuffle", "bDeal", "bcStr", "bSuit", "bChoose"];

// Cribbage's bot functions and what they use; the referee names after them are for the test games here only, never copied into cw-bot.
const CRIB = ["OL_RANKS", "CB_RK", "CB_SET", "cbRk", "cbVal", "cbShow", "cbPegPts", "CB_LV", "CB_ALL", "cbSide", "bShuffle", "cbBotThrow", "cbBotPeg", "cbBotClaim", "cbBotCounter"];
const CB_REF = ["CB_CLAIM_MS", "CB_HOUSE", "cbOpts", "cbElig", "cbFloor", "cbDeck", "cbNew", "cbDeal", "cbScore", "cbRecord", "cbDiscard", "cbPlay", "cbNext",
  "cbShowStart", "cbShowStep", "cbClaim", "cbCounter", "cbReveal", "cbShowNext", "cbAdvance", "cbBotNext"];

// One top-level definition from index.html, by name, as tools/bridgetest.mjs reads it.
function grab(html, name){
  const hits = [...html.matchAll(new RegExp(`^[ \\t]*(const|function)\\*?\\s+${name}\\b`, "gm"))];
  if(hits.length!==1) throw new Error(`index.html has ${hits.length} top-level definitions of ${name}`);
  const fn = hits[0][1]==="function", start = hits[0].index, st = [];
  for(let i=start; i<html.length; i++){
    const ch = html[i], top = st[st.length-1];
    if(top==="'" || top==='"'){ if(ch==="\\") i++; else if(ch===top) st.pop(); continue; }
    if(top==="`"){ if(ch==="\\") i++; else if(ch==="`") st.pop(); else if(ch==="$" && html[i+1]==="{"){ st.push("${"); i++; } continue; }
    if(ch==="/" && html[i+1]==="/"){ i = html.indexOf("\n", i); continue; }
    if(ch==="/" && html[i+1]==="*"){ i = html.indexOf("*/", i) + 1; continue; }
    if(ch==="'" || ch==='"' || ch==="`" || ch==="(" || ch==="[" || ch==="{") st.push(ch);
    else if(ch===")" || ch==="]" || ch==="}"){ st.pop(); if(ch==="}" && fn && !st.length) return html.slice(start, i+1); }
    else if(ch===";" && !fn && !st.length) return html.slice(start, i+1);
  }
  throw new Error(`Couldn't find the end of ${name} in index.html`);
}

// Runs inside cw-bot: f is cw_br__know's view for the seat to play, hidden hands null; the table brBotCall and brBotCard read is rebuilt from it.
const SERVER = `
function brServerTable(f){
  return { cur:{ hands:f.hands.map((h, i)=> h || Array(f.counts[i]).fill(null)), auction:f.auction || [], contract:f.contract, declarer:f.declarer,
    dummy:f.dummy, plays:f.plays || [], tricks:f.tricks || [0, 0], vul:f.vul || [false, false] }, trick:f.trick || [], trickNo:f.trickNo || 0,
    players:[0, 1, 2, 3].map(i=> ({ bot:i===f.act ? f.bot : null })) };
}
function think(f){
  if(brMemo.size > 5000) brMemo.clear();
  const B = brServerTable(f);
  return f.phase==="auction" ? brBotCall(B, f.me) : brBotCard(B, f.me);
}
function safe(f){
  if(f.phase==="auction") return "P";
  const h = f.hands[f.me] || [], led = f.trick && f.trick.length ? f.trick[0].c[1] : null;
  return h.find(c=> c[1]===led) || h[0];
}
return { think, safe, brNew, brCall, brPlay };`;

// Runs inside cw-bot: f is cw_cb__know's view for the bot to move; the table cbBotThrow and cbBotPeg read is rebuilt from it, other hands empty.
// Moves go back as text: a throw as JSON, a card, a claim as digits, No claim as "".
const CB_SERVER = `
function cbServerTable(f){
  return { n:f.n, o:f.o, cur:{ hands:Array.from({length:f.n}, (_, i)=> i===f.me ? f.hand.slice() : []), to:Array.from({length:f.n}, (_, i)=> i===f.me ? f.to : []),
    cribs:f.cribs.map(cr=> ({ owner:cr.owner, cards:[] })), starter:f.starter, peg:f.peg } };
}
function think(f){
  const M = cbServerTable(f), lv = CB_LV[f.bot] ? f.bot : "medium";
  if(f.phase==="discard") return JSON.stringify(cbBotThrow(M, f.me, lv));
  if(f.phase==="peg") return cbBotPeg(M, f.me, lv);
  if(f.stage==="claim") return String(cbBotClaim(f.show, lv));
  const k = cbBotCounter(f.show, lv);
  return k==null ? "" : String(k);
}
function safe(f){
  if(f.phase==="discard") return JSON.stringify(f.hand.slice(0, f.need));
  if(f.phase==="peg") return f.hand.find(c=> f.peg.count + cbVal(c) <= 31);
  if(f.stage==="claim") return String(f.show.total);
  return "";
}
return { think, safe };`;

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const file = new URL("../supabase/functions/cw-bot/index.ts", import.meta.url);
const ts = readFileSync(file, "utf8");
const START = "// >>> bridge engine", END = "// <<< bridge engine", WSTART = "// >>> whist engine", WEND = "// <<< whist engine";
const CSTART = "// >>> cribbage engine", CEND = "// <<< cribbage engine";
const put = (s, start, end, text)=>{
  const a = s.indexOf(start), b = s.indexOf(end);
  if(a < 0 || b < a) throw new Error(`cw-bot/index.ts has no ${start.slice(7)} markers`);
  return s.slice(0, a) + text + s.slice(b);
};
const block = `${START}: written by tools/cwbot.mjs from index.html; don't edit by hand.\nconst BRIDGE = (()=>{\n${NAMES.map(x=> grab(html, x)).join("\n")}\nconst OL_SUIT = OL_SUIT4;\n${SERVER}\n})();\n`;
const wblock = `${WSTART}: written by tools/cwbot.mjs from index.html; don't edit by hand.\n${WHIST.map(x=> grab(html, x)).join("\n")}\n`;
const cblock = `${CSTART}: written by tools/cwbot.mjs from index.html; don't edit by hand.\nconst CRIB = (()=>{\n${CRIB.map(x=> grab(html, x)).join("\n")}\n${CB_SERVER}\n})();\n`;

// What cw_br__know sends for the seat to play: its own hand, declarer's and dummy's to declarer, dummy after the opening lead.
function know(T){
  const c = T.cur, s = T.turn, act = T.phase==="play" && s===c.dummy ? c.declarer : s, open = T.phase==="play" && (T.trick.length || T.trickNo);
  const see = x=> x===s || (c.declarer!=null && act===c.declarer && (x===c.declarer || x===c.dummy)) || (open && x===c.dummy);
  return JSON.parse(JSON.stringify({ game:"bridge", version:T.version, me:s, act, phase:T.phase, bot:T.players[act].bot, dealer:c.dealer, vul:c.vul,
    auction:c.auction, contract:c.contract, declarer:c.declarer, dummy:c.dummy, plays:c.plays, tricks:c.tricks, trick:T.trick, trickNo:T.trickNo,
    counts:c.hands.map(h=> h.length), hands:c.hands.map((h, x)=> see(x) ? h : null) }));
}

const E = new Function("crypto", `${block}\nreturn BRIDGE;`)(webcrypto);
let worst = 0, deals = 0;
for(const [lv, want] of [["easy", 4], ["medium", 2], ["hard", 2]]){
  for(let g = 0; g < want; g++){
    const T = E.brNew("chicago", [0, 1, 2, 3].map(i=> ({ name:"Bot " + i, bot:{ level:lv, persona:"gambler" } })));
    for(let m = 0; T.status==="play" && !T.deals.length && m < 200; m++){
      const f = know(T), t0 = performance.now(), move = E.think(f);
      worst = Math.max(worst, performance.now() - t0);
      const sf = E.safe(f);
      if(T.phase==="play" && !f.hands[f.me].includes(sf)) throw new Error(`${lv}: safe move ${sf} isn't in the hand`);
      if(T.phase==="auction") E.brCall(T, T.turn, move); else E.brPlay(T, T.turn, move);
    }
    if(!T.deals.length) throw new Error(`${lv} deal ${g} didn't finish`);
    deals++;
  }
}
// Whist: a game at each level through the copy, every seat that level, from prKnow's view (cw-bot's know builds the same) with cw-bot's deadline.
const W = new Function("crypto", `${wblock}\nreturn { BOT_VERSION, botBid, botTrumps, botPlay, bcStr };`)(webcrypto);
const L = new Function("crypto", `${engineSource(html)}\nreturn { BOT_PERSONAS, prNew, prDeck, prKnow, prBid, prTrumps, prPlay };`)(webcrypto);
const slow = {};
for(const lv of ["easy", "medium", "hard", "expert", "impossible"]){
  const P = L.prNew([0, 1, 2, 3].map(i=> ({ name:"Bot " + i, bot:{ persona:L.BOT_PERSONAS[i], level:i ? lv : "hard", v:W.BOT_VERSION } })), 10, { dealer:0, decks:Array.from({length:10}, ()=> L.prDeck()) });
  slow[lv] = 0;
  for(let m = 0; P.status==="play" && m < 1000; m++){
    const s = P.turn, k = L.prKnow(P, s), t0 = performance.now();
    k.until = t0 + 1500;
    const x = P.phase==="bid" ? W.botBid(k) : P.phase==="trumps" ? W.botTrumps(k) : W.bcStr(W.botPlay(k));
    if(s) slow[lv] = Math.max(slow[lv], performance.now() - t0);
    if(P.phase==="bid") L.prBid(P, s, x); else if(P.phase==="trumps") L.prTrumps(P, s, x); else L.prPlay(P, s, x);
  }
  if(P.status==="play") throw new Error(`${lv}: the Whist game didn't finish`);
}
// Cribbage: all-bot games through the copy, each move thought from what cw_cb__know sends (cbKnow builds the same) and played as cw_ol_bot_move reads it;
// every safe move is tried on a copy of the game first.
const C = new Function("crypto", `${cblock}\nreturn CRIB;`)(webcrypto);
const R = new Function("crypto", `const ol = {}, state = {};\n${[...CRIB, ...CB_REF].filter((x, i, a)=> a.indexOf(x)===i).map(x=> grab(html, x)).join("\n")}\nreturn { cbNew, cbDiscard, cbPlay, cbClaim, cbCounter, cbAdvance, cbBotNext };`)(webcrypto);
function cbKnow(M, s){
  const c = M.cur, x = M.phase==="show" ? c.shows[c.showAt] : null, P = c.peg;
  return JSON.parse(JSON.stringify({ game:"cribbage", version:M.version, me:s, n:M.n, o:M.o, phase:M.phase, stage:c.stage, bot:M.players[s].bot.level,
    hand:c.hands[s], to:c.to[s], need:c.need, dealer:c.dealer, starter:c.starter, cribs:c.cribs.map(cr=> ({ owner:cr.owner })),
    peg:P ? { count:P.count, seq:P.seq, played:P.played } : null, show:x ? (({ scored, got, ...r })=> r)(x) : null }));
}
function cbMove(M, s, f, m){
  const k = /^[0-9]{1,3}$/.test(m) ? +m : null;
  if(f.phase==="discard") R.cbDiscard(M, s, JSON.parse(m));
  else if(f.phase==="peg") R.cbPlay(M, s, m);
  else if(f.stage==="claim"){ if(k==null) throw new Error(`Cribbage claim ${m} isn't a number`); R.cbClaim(M, s, k); }
  else R.cbCounter(M, s, k);
}
let cbWorst = 0, cbGames = 0;
for(const [n, o] of [[2, {}], [3, { multi:true, comp:true }], [4, { comp:true, pegFlush:true }], [4, { multi:true, goal:61, comp:true }]]){
  for(const lv of ["easy", "medium", "hard"]){
    const M = R.cbNew(Array.from({length:n}, (_, i)=> ({ name:"Bot " + i, bot:{ level:lv } })), o);
    for(let m = 0; M.status==="play"; m++){
      if(m > 5000) throw new Error(`Cribbage ${lv} at ${n}: the game didn't finish`);
      const s = R.cbBotNext(M);
      if(M.cur.until && (M.cur.stage!=="counter" || s < 0)){ R.cbAdvance(M); continue; }
      if(s < 0) throw new Error(`Cribbage ${lv} at ${n}: nobody to move`);
      const f = cbKnow(M, s), t0 = performance.now(), mv = C.think(f);
      cbWorst = Math.max(cbWorst, performance.now() - t0);
      cbMove(structuredClone(M), s, f, C.safe(f));
      cbMove(M, s, f, mv);
    }
    cbGames++;
  }
}
writeFileSync(file, put(put(put(ts, WSTART, WEND, wblock), START, END, block), CSTART, CEND, cblock));
console.log(`cw-bot's engines written. Whist v${W.BOT_VERSION}: ${WHIST.length} definitions, slowest move ${Object.entries(slow).map(([k, v])=> `${k} ${v.toFixed(0)}ms`).join(", ")}. Bridge: ${NAMES.length} definitions, ${deals} bot deals from server views, slowest move ${worst.toFixed(0)}ms. Cribbage: ${CRIB.length} definitions, ${cbGames} bot games from server views, slowest move ${cbWorst.toFixed(0)}ms. Cap 2000ms, Whist deadline 1500ms. Redeploy cw-bot.`);
