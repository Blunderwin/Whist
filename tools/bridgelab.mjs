// Bridge lab (§18 Bots): two engines or levels play the same deals twice, the pairs swapped, as the page's Bot lab does; a's edge in IMPs.
// node tools/bridgelab.mjs [--a new:hard] [--b old:hard] [--old FILE] [--deals 200] [--seed N]
// new is index.html; old is --old, e.g. the last commit's index.html saved to a file. Node 18+ on the Mac.
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const NAMES = ["OL_SUIT", "BR_NAMES", "brIsBid", "brRankOf", "brStrainHTML", "brCallHTML", "brLastBid", "brCalls", "BR_HCP", "brEval", "brSup", "brKeys",
  "brLen", "brUp", "brLegal", "brCheap", "brQStep", "brOpenIs", "brNat1", "brS2", "brPre", "brB1", "brBGen", "brRkEnd", "brNewSuits", "brLongest", "brFitLow",
  "brNewG", "brShown", "brCtx", "brRk", "brMissing", "brDown", "brFits", "brSuitToShow", "BR_RULES", "brWhen", "brCallsOf", "brOwner", "brMemo", "brExplain",
  "brBook", "brShowsHTML", "brWhyHTML", "brTrickPts", "brUnder", "brParts", "brDealScore", "brHonours", "brChicagoVul", "brVul", "brSheet",
  "OL_RANKS", "olRank", "BS", "prDeck", "prMs", "olTop", "brNew", "brDeal", "brCall", "brPlay", "brEnd",
  "BR_BOT", "brKnow", "brPolicy", "brBotCall", "brBotCard", "BR_DBL", "brSample", "brWeight", "brRoll", "brDD", "brDDAfter", "brSearchGen", "brSearch",
  "bShuffle", "bDeal", "bcStr", "bSuit", "bChoose", "BR_COURSE"];

// One top-level definition by name, as tools/bridgetest.mjs reads it; null when this copy of index.html doesn't have it.
function grab(html, name){
  const hits = [...html.matchAll(new RegExp(`^[ \\t]*(const|function)\\*?\\s+${name}\\b`, "gm"))];
  if(!hits.length) return null;
  if(hits.length > 1) throw new Error(`${hits.length} top-level definitions of ${name}`);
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
  throw new Error(`Couldn't find the end of ${name}`);
}
function engine(file){
  const html = readFileSync(file, "utf8"), src = NAMES.map(x=> grab(html, x)).filter(Boolean).join("\n");
  return new Function("crypto", src + "\nreturn { brNew, brDeal, brCall, brPlay, brBotCall, brBotCard, brDealScore };")(webcrypto);
}

const arg = (k, d)=>{ const i = process.argv.indexOf("--" + k); return i > 1 ? process.argv[i + 1] : d; };
const OLD = arg("old", null), N = +arg("deals", 200);
let seed = +arg("seed", 20261208);
const E = { new:engine(new URL("../index.html", import.meta.url)) };
if(OLD) E.old = engine(OLD);
const pick = (key, spec)=>{
  const [e, level] = spec.split(":");
  if(!E[e]) throw new Error(`No ${e} engine${e==="old" ? ": give --old FILE" : ""}`);
  if(!level) throw new Error(`Give ${spec} a level, e.g. ${e}:hard`);
  return { key, e:E[e], level, spec };
};
const A = pick("a", arg("a", "new:hard")), Bx = pick("b", arg("b", OLD ? "old:hard" : "new:medium"));
const R = E.new, st = { a:{ ms:0, n:0, decl:0, made:0, err:0 }, b:{ ms:0, n:0, decl:0, made:0, err:0 } };
const IMP = [20, 50, 90, 130, 170, 220, 270, 320, 370, 430, 500, 600, 750, 900, 1100, 1300, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000];
const rnd = ()=>{ seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const DECK = [..."SHDC"].flatMap(s=> [..."23456789TJQKA"].map(r=> r + s));

// One table: ns and ew each move with their own engine on the new referee. Returns North-South's score.
function table(deck, dealer, ns, ew){
  const who = [ns, ew], T = R.brNew("chicago", [0, 1, 2, 3].map(i=> ({ name:"Bot " + i, bot:{ level:who[i & 1].level } })));
  T.dealer = dealer;
  R.brDeal(T, deck);
  for(let m = 0; T.status==="play" && !T.deals.length && m < 200; m++){
    const s = T.turn, x = who[s & 1], S = st[x.key], t0 = performance.now(), auc = T.phase==="auction";
    const safe = ()=>{ const h = T.cur.hands[s], led = T.trick.length ? T.trick[0].c[1] : null; return h.find(c=> c[1]===led) || h[0]; };
    const fail = e=>{ S.err++; if(S.err <= 3) console.log(`✗ ${x.spec}, ${auc ? "auction" : "play"}: ${e.message}`); };
    let mv = null;
    try{ mv = auc ? x.e.brBotCall(T, s) : x.e.brBotCard(T, s); }catch(e){ fail(e); }
    S.ms += performance.now() - t0; S.n++;
    try{ if(auc) R.brCall(T, s, mv || "P"); else R.brPlay(T, s, mv || safe()); }
    catch(e){ fail(e); if(auc) R.brCall(T, s, "P"); else R.brPlay(T, s, safe()); }
  }
  const d = T.deals[0];
  if(!d || !d.c) return 0;
  const S = st[who[d.c.by & 1].key];
  S.decl++;
  if(d.tricks >= d.c.level + 6) S.made++;
  return (d.c.by & 1 ? -1 : 1) * R.brDealScore(d.c, d.tricks, d.vul[d.c.by & 1]);
}

const imps = [], t0 = Date.now();
const report = n=>{
  const mean = imps.reduce((p, v)=> p + v, 0) / n, sd = Math.sqrt(imps.reduce((p, v)=> p + (v - mean) ** 2, 0) / Math.max(1, n - 1)), e2 = 2 * sd / Math.sqrt(n);
  console.log(`${n} deals, ${((Date.now() - t0) / 1000).toFixed(0)}s: ${A.spec} against ${Bx.spec} ${mean >= 0 ? "+" : ""}${mean.toFixed(2)} ±${e2.toFixed(2)} IMPs a deal${Math.abs(mean) > e2 ? " (clear)" : ""}`);
  return n===N;
};
console.log(`Bridge lab: ${A.spec} against ${Bx.spec}, ${N} deals, each played twice with the pairs swapped.`);
for(let i = 0; i < N; i++){
  const deck = DECK.slice();
  for(let j = 51; j > 0; j--){ const k = Math.floor(rnd() * (j + 1)); [deck[j], deck[k]] = [deck[k], deck[j]]; }
  const d = table(deck, i % 4, A, Bx) - table(deck, i % 4, Bx, A), m = Math.abs(d);
  imps.push(Math.sign(d) * IMP.filter(x=> m >= x).length);
  if((i + 1) % 25===0 || i + 1===N) report(i + 1);
}
for(const x of [A, Bx]){
  const S = st[x.key];
  console.log(`  ${x.key} ${x.spec}: made ${S.made} of ${S.decl} declared (${Math.round(100 * S.made / Math.max(1, S.decl))}%), ${(S.ms / Math.max(1, S.n)).toFixed(1)} ms a move, ${S.err} engine errors`);
}
process.exit(st.a.err + st.b.err ? 1 : 0);
