// Bridge check (§18): index.html's own br* scoring and bidding functions against hand-checked cases. Node 18+ on the Mac.
// node tools/bridgetest.mjs
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const NAMES = ["brTrickPts", "brUnder", "brParts", "brDealScore", "brHonours", "brChicagoVul", "brVul", "brSheet"];

// One top-level definition from index.html, by name, as tools/botlab.mjs reads it.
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

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const B = new Function(NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)();

let n = 0, fails = 0;
const eq = (what, got, want)=>{
  n++;
  if(JSON.stringify(got)!==JSON.stringify(want)){ fails++; console.log(`✗ ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
// "4SX" is four spades doubled, "3N" three no trumps; by is declarer's seat (0 N, 1 E, 2 S, 3 W).
const C = (s, by=0)=>{ const m = /^([1-7])([CDHSN])(X{0,2})$/.exec(s); return { level:+m[1], strain:m[2], dbl:m[3].length, by }; };

[
  ["1N", 7, false, 90], ["3N", 9, false, 400], ["3N", 10, true, 630], ["4S", 10, false, 420],
  ["4H", 11, true, 650], ["5D", 11, false, 400], ["2C", 10, false, 130], ["2SX", 8, false, 470],
  ["2SX", 8, true, 670], ["1CXX", 7, false, 230], ["1NXX", 7, false, 560], ["1NXX", 7, true, 760],
  ["4SX", 11, false, 690], ["4SXX", 11, true, 1480], ["6S", 12, false, 980], ["6N", 12, true, 1440],
  ["7N", 13, true, 2220], ["3N", 7, false, -100], ["4H", 8, true, -200], ["4HX", 7, true, -800],
  ["3NX", 5, false, -800], ["3NXX", 8, false, -200], ["7NX", 9, true, -1100]
].forEach(([c, tricks, vul, want])=> eq(`${c} ${vul ? "vul" : "not vul"}, ${tricks} tricks`, B.brDealScore(C(c), tricks, vul), want));
eq("passed out", B.brDealScore(null, 0, false), 0);

eq("four trump honours", B.brHonours([[], [], ["AH", "KH", "QH", "JH", "2C"], []], "H"), [100, 0]);
eq("five trump honours", B.brHonours([[], [], [], ["AS", "KS", "QS", "JS", "TS"]], "S"), [0, 150]);
eq("four aces at no trumps", B.brHonours([[], ["AS", "AH", "AD", "AC"], [], []], "N"), [0, 150]);
eq("honours split", B.brHonours([["AH", "KH", "QH"], ["JH", "TH"], [], []], "H"), [0, 0]);
eq("four aces in a suit contract", B.brHonours([["AS", "AH", "AD", "AC"], [], [], []], "C"), [0, 0]);

eq("Chicago deal 1", B.brChicagoVul(0, 2), [false, false]);
eq("Chicago deal 2, East deals", B.brChicagoVul(1, 1), [false, true]);
eq("Chicago deal 3, South deals", B.brChicagoVul(2, 2), [true, false]);
eq("Chicago deal 4", B.brChicagoVul(3, 0), [true, true]);

const rubber = [
  { dealer:0, c:C("2S", 0), tricks:8, hands:[["AS", "KS", "QS", "JS"], [], [], []] },
  { dealer:1, c:C("3N", 1), tricks:9 },
  { dealer:2, c:C("4H", 2), tricks:9 },
  { dealer:3, c:C("2D", 3), tricks:10 },
  { dealer:0, c:C("4SX", 0), tricks:10 },
  { dealer:1, c:C("4S", 1), tricks:10 },
  { dealer:2, c:C("1N", 2), tricks:7 }
];
const r2 = B.brSheet(rubber.slice(0, 2), "rubber");
eq("rubber after a game: vulnerability", B.brVul(r2, 2), [false, true]);
eq("rubber after a game: partscores wiped", r2.part, [0, 0]);
const r = B.brSheet(rubber, "rubber");
eq("rubber below the line", r.below, [300, 260]);
eq("rubber above the line", r.above, [150, 590]);
eq("rubber total", r.total, [450, 850]);
eq("rubber games", r.games, [1, 2]);
eq("rubber done", r.done, true);
eq("rubber winner", r.winner, 1);
eq("rubber ignores deals after the end", r.rows.length, 6);
eq("typed honours go above the line", B.brSheet([{ dealer:0, c:C("4S", 0), tricks:10, hon:[0, 100] }], "rubber").above, [0, 100]);

const c = B.brSheet([
  { dealer:0, c:C("3N", 0), tricks:9 },
  { dealer:1, c:null, tricks:0 },
  { dealer:1, c:C("4H", 1), tricks:9 },
  { dealer:2, c:C("2C", 2), tricks:8 },
  { dealer:3, c:C("1N", 0), tricks:8 },
  { dealer:0, c:C("7N", 0), tricks:13 }
], "chicago");
eq("Chicago below the line", c.below, [180, 0]);
eq("Chicago above the line", c.above, [530, 0]);
eq("Chicago total", c.total, [710, 0]);
eq("Chicago deals played", c.played, 4);
eq("Chicago done", c.done, true);
eq("Chicago winner", c.winner, 0);
eq("Chicago rows, pass-out included", c.rows.length, 5);

// Bidding (§18 Bidding): the rule table on set hands, then random deals bid by brBook at all four seats.
const BID = ["OL_SUIT4", "BR_NAMES", "brIsBid", "brRankOf", "brStrainHTML", "brCallHTML", "brLastBid", "brCalls", "BR_HCP", "brEval", "brSup", "brKeys",
  "brLen", "brUp", "brLegal", "brCheap", "brQStep", "brOpenIs", "brNat1", "brS2", "brPre", "brB1", "brBGen", "brRkEnd", "brNewSuits", "brLongest", "brFitLow",
  "brNewG", "brShown", "brCtx", "brRk", "brMissing", "brDown", "brFits", "brSuitToShow", "BR_RULES", "brWhen", "brCallsOf", "brOwner", "brMemo", "brExplain",
  "brBook", "brShowsHTML", "brWhyHTML", ...NAMES, "OL_RANKS", "olRank", "BS", "prDeck", "prMs", "olTop", "brNew", "brDeal", "brCall", "brPlay", "brEnd",
  "BR_BOT", "brKnow", "brPolicy", "brBotCall", "brBotCard", "BR_DBL", "brSample", "brWeight", "brRoll", "brDD", "brDDAfter", "brSearchGen", "brSearch",
  "bShuffle", "bDeal", "bcStr", "bSuit", "bChoose", "BR_COURSE", "brDeckOf", "brCourseDeal"];
const R = new Function("crypto", BID.map(x=> grab(html, x)).join("\n") + "\nconst OL_SUIT = OL_SUIT4;\nreturn { brEval, brBook, brExplain, brCalls, brCtx, brFits, brIsBid, brRankOf, brWhyHTML, brNew, brCall, brPlay, brBotCall, brBotCard, BR_COURSE, brDeckOf, brCourseDeal };")(webcrypto);
const hand = s=> s.split(" ").flatMap(p=> [...p.slice(2)].map(r=> r + p[0]));
const auc = (dealer, calls)=> calls.split(" ").filter(Boolean).map((call, i)=> ({ s:(dealer + i) % 4, call }));
[
  ["1S", "", "S:AKQ52 H:K32 D:432 C:32"], ["1C", "", "S:KQ32 H:A32 D:K32 C:Q32"], ["1N", "", "S:AK32 H:AQ2 D:K32 C:Q32"],
  ["2H", "", "S:A2 H:AKQ32 D:KQ2 C:432"], ["2N", "", "S:AKQ2 H:AK2 D:KQ2 C:Q32"], ["2C", "", "S:AKQ2 H:AKQ2 D:AK2 C:32"],
  ["3H", "", "S:2 H:KQJT765 D:432 C:A2"], ["P", "", "S:5432 H:432 D:432 C:432"], ["1D", "1C P", "S:5432 H:432 D:432 C:432"],
  ["1S", "1C P", "S:KQ432 H:32 D:432 C:432"], ["2N", "1C P", "S:AK32 H:KQ2 D:K32 C:432"], ["2H", "1H P", "S:432 H:K32 D:Q432 C:432"],
  ["2S", "1H P", "S:AK432 H:32 D:KQ2 C:432"], ["2S", "1N P", "S:KJ432 H:32 D:432 C:432"], ["5D", "1S P 3S P 4N P", "S:KQ32 H:A32 D:A32 C:432"]
].forEach(([want, calls, h])=>{ const a = auc(0, calls); eq(`book after "${calls || "nothing"}", ${h}`, R.brBook(a, a.length % 4, hand(h)).call, want); });
const why = (calls, i)=> R.brExplain(auc(0, calls), i);
eq("1♣ alerted", !!why("1C", 0).alert, true);
eq("1♦ reply to 1♣ alerted", !!why("1C P 1D", 2).alert, true);
eq("2♣ alerted", !!why("2C", 0).alert, true);
eq("1♥ not alerted", !!why("1H", 0).alert, false);
eq("4NT after a fit is key-card Blackwood", (why("1S P 3S P 4N", 4).rule || {}).id, "rk-ask");

let seed = 20261204, bad = 0, played = 0, out = 0, games = 0, slams = 0;
const rnd = ()=>{ seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const DECK = [..."SHDC"].flatMap(st=> [..."23456789TJQKA"].map(r=> r + st)), gaps = {}, samples = [];
const miss = msg=>{ bad++; if(bad <= 10) console.log(`✗ ${msg}`); };
for(let d = 0; d < 1000; d++){
  const deck = DECK.slice();
  for(let i = 51; i > 0; i--){ const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands = [0, 1, 2, 3].map(s=> deck.slice(s * 13, s * 13 + 13)), a = [];
  for(let s = d % 4; ; s = (s + 1) % 4){
    const pick = R.brBook(a, s, hands[s]), ok = R.brCalls(a, s), c = pick.call, tag = `deal ${d}, after ${a.map(e=> e.call).join(" ") || "nothing"}`;
    if(!(c==="P" || (c==="X" && ok.X) || (c==="XX" && ok.XX) || (R.brIsBid(c) && R.brRankOf(c) >= ok.min))){ miss(`${tag}: illegal ${c}`); break; }
    if(!pick.rule){ const role = R.brCtx(a, s).role; gaps[role] = (gaps[role] || 0) + 1; }
    a.push({ s, call:c });
    const ex = R.brExplain(a, a.length - 1);
    if(pick.rule && ex.rule!==pick.rule) miss(`${tag}: ${c} chosen by ${pick.rule.id}, explained by ${ex.rule ? ex.rule.id : "nothing"}`);
    else if(pick.rule && !R.brFits(R.brEval(hands[s]), ex.shows)) miss(`${tag}: ${c} doesn't fit its own explanation`);
    const lastBid = a.findLast(e=> R.brIsBid(e.call)), passes = a.length - 1 - a.findLastIndex(e=> e.call!=="P");
    if((!lastBid && a.length===4) || (lastBid && passes===3)){
      played++;
      if(!lastBid) out++;
      else if(+lastBid.call[0] >= 6) slams++;
      else if(+lastBid.call[0] >= { C:5, D:5, H:4, S:4, N:3 }[lastBid.call[1]]) games++;
      if(samples.length < 6) samples.push(`${"NESW"[d % 4]} deals: ${a.map(e=> e.call).join(" ")}`);
      break;
    }
    if(a.length > 60){ miss(`deal ${d}: the auction runs on (${a.map(e=> e.call).join(" ")})`); break; }
  }
}
eq("random auctions: illegal, mismatched or endless calls", bad, 0);
eq("random auctions: openings with no rule", gaps.open || 0, 0);
console.log(`${played} random deals: ${out} passed out, ${games} games, ${slams} slams. No rule fitted, by role: ${JSON.stringify(gaps)}`);
samples.forEach(x=> console.log("  " + x));

// Beginners' course (§18 Course): each part's deal is a whole deck, the book bids each auc as written, and every part stops where it should.
let crs = 0;
R.BR_COURSE.forEach((L, i)=>{
  const tag = `course part ${i + 1}`, deck = R.brDeckOf(L.hands, L.dealer);
  eq(`${tag}: a whole deck`, new Set(deck).size===52 && deck.every(c=> DECK.includes(c)), true);
  const T = R.brNew("chicago", [0, 1, 2, 3].map(s=> ({ name:"Bot " + s, bot:{ level:"easy", persona:"professor" } })));
  try{
    T.course = i;
    R.brCourseDeal(T, L);
    for(let m = 0; T.phase==="auction" && m < 60; m++) R.brCall(T, T.turn, R.brBotCall(T, T.turn));
    if(L.auc) eq(`${tag}: the book's auction`, (T.deals.length ? T.deals[0].auction : T.cur.auction).map(e=> e.call).join(" "), L.auc);
    for(let m = 0; T.status==="play" && !T.deals.length && m < 60; m++) R.brPlay(T, T.turn, R.brBotCard(T, T.turn));
    eq(`${tag}: stops ${L.auc ? "when the auction ends" : `after ${L.stop} tricks`}`, T.deals.length ? T.deals[0].plays.length : -1, L.auc ? 0 : L.stop);
  }catch(e){ crs++; console.log(`✗ ${tag}: ${e.message}`); }
});
eq("course parts: moves the referee refused", crs, 0);

// Easy bots (§18 Bots): bot-only rubbers and Chicagos through the referee, which throws on any illegal move.
let errs = 0, dealsN = 0, contracts = 0, made = 0;
for(let g = 0; dealsN < 300 && g < 200; g++){
  const T = R.brNew(g % 2 ? "chicago" : "rubber", [0, 1, 2, 3].map(i=> ({ name:"Bot " + i, bot:{ level:"easy" } })));
  for(let m = 0; T.status==="play" && m < 2000; m++){
    const s = T.turn;
    try{ if(T.phase==="auction") R.brCall(T, s, R.brBotCall(T, s)); else R.brPlay(T, s, R.brBotCard(T, s)); }
    catch(e){ errs++; if(errs <= 5) console.log(`✗ bot game ${g}, ${T.phase}: ${e.message}`); break; }
  }
  for(const d of T.deals){ dealsN++; if(d.c){ contracts++; if(d.tricks >= d.c.level + 6) made++; } }
}
eq("bot games: moves the referee refused", errs, 0);
console.log(`${dealsN} bot deals: ${contracts} contracts, ${made} made (${Math.round(100*made/Math.max(1, contracts))}%)`);

// Medium and Hard bots (§18 Bots): a few whole deals through the referee, timed. Strength is the page's Bot lab's job.
for(const [lv, want] of [["medium", 5], ["hard", 3]]){
  let refused = 0, got = 0;
  const t0 = Date.now();
  for(let g = 0; got < want && g < 10; g++){
    const T = R.brNew("chicago", [0, 1, 2, 3].map(i=> ({ name:"Bot " + i, bot:{ level:lv } })));
    for(let m = 0; T.status==="play" && !T.deals.length && m < 200; m++){
      const s = T.turn;
      try{ if(T.phase==="auction") R.brCall(T, s, R.brBotCall(T, s)); else R.brPlay(T, s, R.brBotCard(T, s)); }
      catch(e){ refused++; console.log(`✗ ${lv} deal ${g}, ${T.phase}: ${e.message}`); break; }
    }
    got++;
  }
  eq(`${lv} bots: moves the referee refused`, refused, 0);
  console.log(`${lv}: ${got} deals in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

console.log(fails ? `${fails} of ${n} checks failed` : `All ${n} checks pass`);
process.exit(fails ? 1 : 0);
