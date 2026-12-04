// Whist tutorial check (§17 Tutorial): index.html's WH_TUT plays out on the page's own practice referee as scripted. Node 18+ on the Mac.
// node tools/tuttest.mjs
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

// One top-level definition from index.html, by name, as tools/botlab.mjs reads it.
function grab(html, name){
  const hits = [...html.matchAll(new RegExp(`^[ \\t]*(const|function)\\s+${name}\\b`, "gm"))];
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

const NAMES = ["DEFAULTS", "MAX_START_CARDS", "startCap", "OL_RANKS", "olRank", "BS", "bidOrder", "highestBidder", "roundScore", "totals",
  "prDeck", "prNew", "prDeal", "prMs", "prBan", "prBid", "prTrumps", "prPlay", "prAct", "prGame", "prBotMove", "WH_TUT", "tuDeck", "tuNext", "tuStep"];
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const T = new Function("crypto", NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)(webcrypto);

let n = 0, fails = 0;
const eq = (what, got, want)=>{
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if(a!==b){ fails++; console.log(`FAIL ${what}: got ${a}, want ${b}`); }
};

const W = T.WH_TUT, all = W.flatMap(S=> S.hands.flatMap(h=> h.split(" ")));
eq("no card twice in a hand", W.every(S=> { const h = S.hands.flatMap(x=> x.split(" ")); return new Set(h).size===h.length; }), true);
eq("every card real", all.every(c=> /^[2-9TJQKA][SHDC]$/.test(c)), true);
W.forEach((S, r)=> eq(`hand ${r + 1}: ${W.length - r} cards each`, S.hands.map(h=> h.split(" ").length), [0, 1, 2].map(()=> W.length - r)));

const P = T.prNew(["You", "Left", "Right"].map((name, i)=> ({ name, bot:i ? { persona:{}, level:"medium" } : null })), W.length,
  { dealer:0, decks:W.map((S, r)=> T.tuDeck(S.hands, r % 3)) });
Object.assign(P, { tut:true, coach:null });
const ban = [], moves = W.map(()=> 0);
let guard = 0;
while(P.status==="play" && guard++ < 200){
  const r = P.roundIdx, c = P.cur;
  if(P.phase==="bid" && c.bids.every(b=> b==null)) eq(`hand ${r + 1}: dealt as scripted`, c.hands.map(h=> h.join(" ")), W[r].hands);
  if(P.phase==="bid" && P.turn===c.dealerIndex) ban.push(T.prBan(P));
  if(P.turn!==0){ T.prBotMove(P); continue; }
  const [fn, x] = T.tuNext(P), step = T.tuStep(r, c.bids[0], c.trumpsBy, c.cards - c.hands[0].length), h = c.hands[0], led = P.trick.length ? P.trick[0].c[1] : null;
  const alt = fn==="cw_ol_bid" ? [...Array(c.cards + 1).keys()].find(b=> b!==x && b!==T.prBan(P))
    : fn==="cw_ol_trumps" ? [..."SHDCN"].find(k=> k!==x)
    : h.find(k=> k!==x && (!led || k[1]===led || !h.some(y=> y[1]===led)));
  if(alt!=null){
    const v0 = P.version;
    T.prAct(P, fn, { p_bid:alt, p_suit:alt, p_card:alt });
    eq(`hand ${r + 1}: ${fn} ${alt} coached, nothing moves, coach line written`, [!!P.coach, P.version===v0, !!step.no], [true, true, true]);
  }
  T.prAct(P, fn, { p_bid:x, p_suit:x, p_card:x });
  eq(`hand ${r + 1}: ${fn} ${x} goes through uncoached`, P.coach, null);
  moves[r]++;
}
eq("game over", P.status, "done");
eq("bids", P.rounds.map(x=> x.bids), W.map(S=> S.bids));
eq("trumps", P.rounds.map(x=> x.trumps), W.map(S=> S.trumps));
eq("tricks", P.rounds.map(x=> x.tricks), [[0, 2, 1], [2, 0, 0], [1, 0, 0]]);
eq("the dealer's hook bars 1, then 0, then nothing on the last hand", ban, [1, 0, null]);
eq("scores", T.totals(T.prGame(P)), [33, 12, 31]);
W.forEach((S, r)=> eq(`hand ${r + 1}: a tip for each of your moves`, S.you.length, moves[r]));

console.log(fails ? `${fails} of ${n} checks failed` : `All ${n} checks pass`);
process.exit(fails ? 1 : 0);
