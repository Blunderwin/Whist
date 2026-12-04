// cw-bot's Bridge engine (§18 Online bots): copies index.html's Bridge bidding, referee and bot functions, by name, into
// supabase/functions/cw-bot/index.ts between its bridge engine markers, after playing bot deals through the copy from what
// cw_br__know sends. Writes nothing if a move fails. Node 18+ on the Mac. Run after any br* change, then redeploy cw-bot.
// node tools/cwbot.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const NAMES = ["OL_SUIT", "BR_NAMES", "brIsBid", "brRankOf", "brStrainHTML", "brCallHTML", "brLastBid", "brCalls", "BR_HCP", "brEval", "brSup", "brKeys",
  "brLen", "brUp", "brLegal", "brCheap", "brQStep", "brOpenIs", "brNat1", "brS2", "brPre", "brB1", "brBGen", "brRkEnd", "brNewSuits", "brLongest", "brFitLow",
  "brNewG", "brShown", "brCtx", "brRk", "brMissing", "brDown", "brFits", "brSuitToShow", "BR_RULES", "brWhen", "brCallsOf", "brOwner", "brMemo", "brExplain",
  "brBook", "brShowsHTML", "brWhyHTML", "brTrickPts", "brUnder", "brParts", "brDealScore", "brHonours", "brChicagoVul", "brVul", "brSheet",
  "OL_RANKS", "olRank", "BS", "prDeck", "prMs", "olTop", "brNew", "brDeal", "brCall", "brPlay", "brEnd",
  "BR_BOT", "brKnow", "brPolicy", "brBotCall", "brBotCard", "BR_DBL", "brSample", "brWeight", "brRoll", "brDD", "brDDAfter", "brSearch",
  "bShuffle", "bDeal", "bcStr", "bSuit", "bChoose"];

// One top-level definition from index.html, by name, as tools/bridgetest.mjs reads it.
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

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const file = new URL("../supabase/functions/cw-bot/index.ts", import.meta.url);
const ts = readFileSync(file, "utf8");
const START = "// >>> bridge engine", END = "// <<< bridge engine";
const a = ts.indexOf(START), b = ts.indexOf(END);
if(a < 0 || b < a) throw new Error("cw-bot/index.ts has no bridge engine markers");
const block = `${START}: written by tools/cwbot.mjs from index.html; don't edit by hand.\nconst BRIDGE = (()=>{\n${NAMES.map(x=> grab(html, x)).join("\n")}\n${SERVER}\n})();\n`;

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
writeFileSync(file, ts.slice(0, a) + block + ts.slice(b));
console.log(`cw-bot's Bridge engine written: ${NAMES.length} definitions; ${deals} bot deals from server views; slowest move ${worst.toFixed(0)}ms (cap 2000). Redeploy cw-bot.`);
