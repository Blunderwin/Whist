// Bridge lab (§18 Bots): bot variants play the same deals twice, the pairs swapped, scored in IMPs. Every deal is also solved double dummy
// (all four hands open), which splits each edge into bidding and play and grades each table's auction against par. Node 18+.
// node tools/bridgelab.mjs --only BRH,BRM                   Medium against Hard (the first is the reference), --deals each
// node tools/bridgelab.mjs --only BRH,BRH.old --old FILE    this index.html's Hard against FILE's, e.g. the last commit's index.html
// node tools/bridgelab.mjs --only BRH --deals 200           one variant at every seat: its auctions against par, its play against double dummy
// node tools/bridgelab.mjs --check                          the solver against the page's brDD, par on set tables, full-deal timing
// node tools/bridgelab.mjs --merge shards                   one report from a folder of --out files (botlab.yml, game=bridge)
// Options: --deals N (200 a match-up) --threads N --minutes M --seed N --part N --old FILE --save 1|0 --out FILE, and --o key:value,... for
// vul (1 by board, 0 nobody), par (1 all 20 contracts solved, 0 only those bid) and budget (solver nodes a deal, 0 none). Reports go to lab/reports.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { webcrypto } from "node:crypto";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { seeded } from "./labengine.mjs";

const PAGE = new URL("../index.html", import.meta.url);
const NAMES = ["OL_SUIT", "OL_SUIT4", "BR_NAMES", "brIsBid", "brRankOf", "brStrainHTML", "brCallHTML", "brLastBid", "brCalls", "BR_HCP", "brEval", "brSup", "brKeys",
  "brLen", "brUp", "brLegal", "brCheap", "brQStep", "brOpenIs", "brNat1", "brS2", "brPre", "brB1", "brBGen", "brRkEnd", "brNewSuits", "brLongest", "brFitLow",
  "brNewG", "brShown", "brCtx", "brRk", "brMissing", "brDown", "brFits", "brSuitToShow", "BR_RULES", "brWhen", "brCallsOf", "brOwner", "brMemo", "brExplain",
  "brBook", "brShowsHTML", "brWhyHTML", "brTrickPts", "brUnder", "brParts", "brDealScore", "brHonours", "brChicagoVul", "brVul", "brSheet",
  "OL_RANKS", "olRank", "BS", "prDeck", "prMs", "olTop", "brNew", "brDeal", "brCall", "brPlay", "brEnd",
  "BR_BOT", "brKnow", "brPolicy", "brBotCall", "brBotCard", "BR_DBL", "brSample", "brWeight", "brRoll", "brDD", "brDDAfter", "brSearchGen", "brSearch",
  "bShuffle", "bDeal", "bcStr", "bSuit", "bChoose", "BR_COURSE"];

// A variant is a level's row of BR_BOT with cfg over it, a persona (doubling appetite, BR_DBL), and bid over the engine's bidding thresholds
// (BR_BID). KEY.old plays the --old engine.
const VARIANTS = [
  { key:"BRE", level:"easy", cfg:{}, what:"Easy as shipped" },
  { key:"BRM", level:"medium", cfg:{}, what:"Medium as shipped" },
  { key:"BRH", level:"hard", cfg:{}, what:"Hard as shipped" },
  { key:"BRM0", level:"medium", cfg:{ weigh:false, draw:1 }, what:"Medium not weighing samples by the auction" },
  { key:"BRH20", level:"hard", cfg:{ samples:20 }, what:"Hard at 20 samples" },
  { key:"BRH80", level:"hard", cfg:{ samples:80 }, what:"Hard at 80 samples" },
  { key:"BRHX32", level:"hard", cfg:{ exact:32, nodes:40000 }, what:"Hard exact from 32 cards, 40,000 nodes a sample" },
  { key:"BRHG", level:"hard", persona:"gambler", cfg:{}, what:"Hard with the Gambler's doubling appetite" },
  { key:"BRH26", level:"hard", cfg:{}, bid:{ game:26 }, what:"Hard bidding game on 26 points together" },
  { key:"BRHE1", level:"hard", cfg:{}, bid:{ est:1 }, what:"Hard reading partner as the floor of their range plus 1" },
  { key:"BRHE0", level:"hard", cfg:{}, bid:{ est:0 }, what:"Hard reading partner as the floor of their range" },
  { key:"BRHS", level:"hard", cfg:{}, bid:{ sest:true, nt6:true }, what:"Hard asking for slam on partner's likely points, and bidding 6NT with no fit" },
  { key:"BRHO10", level:"hard", cfg:{}, bid:{ over:10 }, what:"Hard overcalling on 10+ (13+ at the three level)" },
  { key:"BRHO11", level:"hard", cfg:{}, bid:{ over:11 }, what:"Hard overcalling on 11+ (14+ at the three level)" },
  { key:"BRH24", level:"hard", cfg:{}, bid:{ game:24 }, what:"Hard bidding game on 24 points together" },
  { key:"BRHS0", level:"hard", cfg:{}, bid:{ sest:true }, what:"Hard asking for slam on partner's likely points, no 6NT" },
  { key:"BRHN6", level:"hard", cfg:{}, bid:{ nt6:true }, what:"Hard bidding 6NT with slam points and no fit, the slam ask as shipped" },
  { key:"BRHC", level:"hard", cfg:{}, bid:{ est:1, sest:true, nt6:true }, what:"Hard reading partner as floor plus 1, asking for slam on that, and bidding 6NT" },
  { key:"BRHX28", level:"hard", cfg:{ exact:28, nodes:20000 }, what:"Hard exact from 28 cards, 20,000 nodes a sample" },
  { key:"BRHX32Q", level:"hard", cfg:{ exact:32, nodes:20000 }, what:"Hard exact from 32 cards, 20,000 nodes a sample" },
  { key:"BRH80X", level:"hard", cfg:{ samples:80, exact:32, nodes:40000 }, what:"Hard at 80 samples, exact from 32 cards, 40,000 nodes" },
  { key:"BRHT5", level:"hard", cfg:{ exact:32, nodes:40000, total:480000 }, what:"Hard exact from 32 cards, 40,000 nodes a sample, 480,000 a move (shipped Hard's most)" },
  { key:"BRHT8", level:"hard", cfg:{ exact:32, nodes:40000, total:800000 }, what:"Hard exact from 32 cards, 40,000 nodes a sample, 800,000 a move" },
  { key:"BRH80T5", level:"hard", cfg:{ samples:80, exact:32, nodes:40000, total:480000 }, what:"Hard at 80 samples, exact from 32 cards, 40,000 nodes a sample, 480,000 a move" },
  { key:"BRH80T8", level:"hard", cfg:{ samples:80, exact:32, nodes:40000, total:800000 }, what:"Hard at 80 samples, exact from 32 cards, 40,000 nodes a sample, 800,000 a move" },
  { key:"BRHB0", level:"hard", cfg:{}, bid:{ sest:false, nt6:false }, what:"Hard bidding as before 11 Dec: slam ask on partner's floor, no 6NT" }
];

const RANKS = "23456789TJQKA", SUITS = "SHDC", STRAINS = "CDHSN", SEATS = ["North", "East", "South", "West"];
const DECK = [...SUITS].flatMap(s=> [...RANKS].map(r=> r + s));
const ALL = [...STRAINS].flatMap(st=> [0, 1, 2, 3].map(d=> [st, d]));
const IMP = [20, 50, 90, 130, 170, 220, 270, 320, 370, 430, 500, 600, 750, 900, 1100, 1300, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000];
const BOARD_VUL = [0, 1, 2, 3, 1, 2, 3, 0, 2, 3, 0, 1, 3, 0, 1, 2], VUL = [[false, false], [true, false], [false, true], [true, true]];
const GAME = { C:5, D:5, H:4, S:4, N:3 };
const CATS = ["par", "missed game", "missed slam", "wrong contract", "partscore down", "game down", "slam down", "outbid", "over-competed", "passed out"];
const UNDER = ["missed game", "missed slam", "outbid", "passed out"];
const STATS = ["ms", "moves", "slow", "errs", "decl", "made", "dt", "dn", "ft", "fn"];

const imp = d=>{ const m = Math.abs(d); return Math.sign(d) * IMP.filter(x=> m >= x).length; };
const mean = a=> a.reduce((x, y)=> x + y, 0) / Math.max(1, a.length);
const sdev = a=>{ if(a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((x, y)=> x + (y - m) ** 2, 0) / (a.length - 1)); };
const blank = ()=> Object.fromEntries(STATS.map(k=> [k, 0]));
const cls = (L, st)=> L >= 7 ? 3 : L===6 ? 2 : L >= GAME[st] ? 1 : 0;
const masks = hs=> hs.map(h=>{ const m = [0, 0, 0, 0]; for(const c of h) m[SUITS.indexOf(c[1])] |= 1 << RANKS.indexOf(c[0]); return m; });

// One top-level definition by name; null when this copy of index.html doesn't have it.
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
// OL_SUIT is a let since six-suit decks (§16), which grab skips; such a page gets OL_SUIT4 under that name, as cwbot.mjs does.
const engineSrc = html=>{
  const src = NAMES.map(x=> grab(html, x)).filter(Boolean).join("\n");
  return /^[ \t]*const OL_SUIT\b/m.test(src) ? src : src + "\nconst OL_SUIT = OL_SUIT4;";
};
function load(src, con, rand){
  const M = Object.create(Math);
  M.random = ()=> rand.fn();
  return new Function("crypto", "console", "Math", `${src}\nreturn { brNew, brDeal, brCall, brPlay, brBotCall, brBotCard, brDealScore, brExplain, brMemo, BR_BOT, BR_BID:typeof BR_BID!=="undefined" ? BR_BID : null, brDD:typeof brDD==="function" ? brDD : null };`)(webcrypto, con, M);
}
function dealOf(seed, i){
  const f = seeded(seed, i, 0x5bd1e995, 0x2545f491), d = DECK.slice();
  for(let j=51;j>0;j--){ const k = Math.floor(f() * (j + 1)); [d[j], d[k]] = [d[k], d[j]]; }
  return d;
}

// Double dummy for one strain (tr: suit index, -1 no trumps), North-South maximising. Hands are per-suit rank bitmasks. Null-window
// searches with a table at each trick's start, keyed by the leader and each suit's owners in rank order (played cards drop out), holding
// bounds on North-South's tricks from there; the leader's sure top tricks and one hand's run of top trumps cut early. The table is
// cleared past 8,000,000 entries (a Map holds under 16.7M). Throws { budget } once budget searches are spent.
function ddSolver(cards, tr, budget){
  const H = cards.map(h=> h.slice()), tk = [0, 0, 0, 0], TT = new Map(), STOP = { budget:true };
  const pc = x=>{ let n = 0; for(; x; x &= x - 1) n++; return n; }, hi = x=> 31 - Math.clz32(x);
  const all = s=> H[0][s] | H[1][s] | H[2][s] | H[3][s];
  let left = H[0].reduce((a, m)=> a + pc(m), 0), nodes = 0;
  const total = left;
  const key = l=>{
    let k = "" + l;
    for(let s=0;s<4;s++){
      const a = all(s);
      let c = 1;
      for(let r=12;r>=0;r--) if(a >> r & 1) c = c * 4 + (H[0][s] >> r & 1 ? 0 : H[1][s] >> r & 1 ? 1 : H[2][s] >> r & 1 ? 2 : 3);
      k += "." + c;
    }
    return k;
  };
  const beats = (m, w)=> (m >> 4)===(w >> 4) ? (m & 15) > (w & 15) : (m >> 4)===tr;
  const gen = (seat, ls)=>{
    const h = H[seat], out = [];
    for(let s=0;s<4;s++){
      if(ls >= 0 && h[ls] && s!==ls) continue;
      const m = h[s];
      if(!m) continue;
      const R = all(s) | tk[s];
      let prev = false;
      for(let r=12;r>=0;r--){
        if(!(R >> r & 1)) continue;
        const mine = (m >> r & 1)===1;
        if(mine && !prev) out.push(s * 16 + r);
        prev = mine;
      }
    }
    return out;
  };
  const score = (m, seat, pos, w, ws)=>{
    const s = m >> 4, r = m & 15;
    if(!pos){
      const top = (all(s) >> (r + 1))===0, p = H[(seat + 2) & 3][s], q = H[(seat + 1) & 3][s] | H[(seat + 3) & 3][s];
      return (top ? 60 : p && (!q || hi(p) > hi(q)) ? 40 : 0) + (s===tr ? 5 : 0) - r;
    }
    if(((ws ^ seat) & 1)===0) return 30 - r - (s===tr && (w >> 4)!==tr ? 40 : 0);
    return beats(m, w) ? 60 - r : 30 - r - (s===tr ? 40 : 0);
  };
  const sure = l=>{
    const h = H[l], o1 = H[(l + 1) & 3], o2 = H[(l + 3) & 3], ot = tr >= 0 && (o1[tr] || o2[tr]);
    let n = 0;
    for(let s=0;s<4;s++){
      const a = all(s);
      let k = 0;
      for(let r=12;r>=0;r--){ if(!(a >> r & 1)) continue; if(h[s] >> r & 1) k++; else break; }
      if(k && ot && s!==tr) k = Math.min(k, o1[tr] ? pc(o1[s]) : 99, o2[tr] ? pc(o2[s]) : 99);
      n += k;
    }
    return n;
  };
  const trumps = ()=>{
    if(tr < 0) return 0;
    const a = all(tr);
    if(!a) return 0;
    const r = hi(a), o = H[0][tr] >> r & 1 ? 0 : H[1][tr] >> r & 1 ? 1 : H[2][tr] >> r & 1 ? 2 : 3;
    let k = 0;
    for(let x=r; x>=0; x--){ if(!(a >> x & 1)) continue; if(H[o][tr] >> x & 1) k++; else break; }
    return o & 1 ? -k : k;
  };
  const step = (l, pos, target, ls, w, ws)=>{
    const seat = (l + pos) & 3, max = !(seat & 1), ms = gen(seat, pos ? ls : -1);
    if(ms.length > 1){
      for(let j=0;j<ms.length;j++) ms[j] += (score(ms[j], seat, pos, w, ws) + 200) * 1024;
      ms.sort((x, y)=> y - x);
      for(let j=0;j<ms.length;j++) ms[j] &= 1023;
    }
    for(const m of ms){
      const s = m >> 4, bit = 1 << (m & 15);
      H[seat][s] ^= bit; tk[s] |= bit;
      const win = !pos || beats(m, w), nw = win ? m : w, nws = win ? seat : ws;
      let r;
      if(pos===3){
        const sv = tk.slice();
        tk.fill(0); left--;
        r = search(nws, target - (nws & 1 ? 0 : 1));
        left++;
        for(let x=0;x<4;x++) tk[x] = sv[x];
      } else r = step(l, pos + 1, target, pos ? ls : s, nw, nws);
      H[seat][s] ^= bit; tk[s] &= ~bit;
      if(r===max) return r;
    }
    return !max;
  };
  const search = (l, target)=>{
    if(target <= 0) return true;
    if(target > left) return false;
    const k = key(l), e = TT.get(k);
    if(e){ if(e[0] >= target) return true; if(e[1] < target) return false; }
    const ts = trumps();
    if(ts > 0 && ts >= target) return true;
    if(ts < 0 && left + ts < target) return false;
    const q = sure(l);
    if(!(l & 1)){ if(q >= target) return true; } else if(left - q < target) return false;
    if(++nodes > budget) throw STOP;
    const ok = step(l, 0, target, -1, 0, l), f = e || [0, left];
    if(ok){ if(target > f[0]) f[0] = target; } else if(target - 1 < f[1]) f[1] = target - 1;
    if(!e){ if(TT.size >= 8000000) TT.clear(); TT.set(k, f); }
    return ok;
  };
  const solve = (l, g)=>{
    g = Math.max(0, Math.min(left, g));
    if(search(l, g)){ while(g < left && search(l, g + 1)) g++; return g; }
    do g--; while(!search(l, g));
    return g;
  };
  return { solve, total, nodes:()=> nodes };
}
// Tricks for each [strain, declarer] in want, from full hands: { t:{ strain:[N, E, S, W] }, nodes }. One solver a strain, shared by its leads.
function ddTricks(hands, want, budget){
  const base = masks(hands), t = {};
  let nodes = 0;
  for(const st of STRAINS){
    const ds = [0, 2, 1, 3].filter(d=> want.some(w=> w[0]===st && w[1]===d));
    if(!ds.length) continue;
    const S = ddSolver(base, st==="N" ? -1 : SUITS.indexOf(st), budget - nodes);
    t[st] = [null, null, null, null];
    let g = 7;
    for(const d of ds){ g = S.solve((d + 1) & 3, g); t[st][d] = d & 1 ? S.total - g : g; }
    nodes += S.nodes();
  }
  return { t, nodes };
}
// Approximate par from the full table: each pair's making contracts, each against the other pair's best answer above it (bid on and make,
// or sacrifice doubled); the pair with the bigger plain making score owns the deal. score is North-South's; owner 0, 1 or null (passed out).
function parOf(t, vul, score){
  const best = (side, st)=> Math.max(t[st][side], t[st][side + 2]);
  const sc = (side, L, st, dbl)=> score({ level:L, strain:st, dbl, by:t[st][side] >= t[st][side + 2] ? side : side + 2 }, best(side, st), vul[side]);
  const val = side=>{
    let top = null, plain = -1;
    for(let r=0;r<35;r++){
      const L = Math.floor(r / 5) + 1, st = STRAINS[r % 5];
      if(best(side, st) < L + 6) continue;
      let v = sc(side, L, st, 0);
      plain = Math.max(plain, v);
      for(let q=r+1;q<35;q++){
        const L2 = Math.floor(q / 5) + 1, s2 = STRAINS[q % 5], made = best(1 - side, s2) >= L2 + 6;
        v = Math.min(v, -sc(1 - side, L2, s2, made ? 0 : 1));
      }
      if(top===null || v > top) top = v;
    }
    return top===null ? null : { v:top, plain };
  };
  const ns = val(0), ew = val(1);
  if(!ns && !ew) return { score:0, owner:null };
  const owner = !ew || (ns && ns.plain >= ew.plain) ? 0 : 1;
  return { score:owner ? -ew.v : ns.v, owner };
}
// One table's contract against par: a category, the side it's put on (null: nobody), and the IMPs that side got below par.
function grade(t, par, c, vul, score){
  const ddT = c ? t[c.strain][c.by] : 0, side = c ? c.by & 1 : null, dd = c ? (side ? -1 : 1) * score(c, ddT, vul[side]) : 0, O = par.owner;
  const lossFor = s=> (s ? -1 : 1) * (par.score - dd), out = (who, k)=> ({ who, k, imp:imp(lossFor(who)) });
  const maxCls = s=> Math.max(...[...STRAINS].map(st=>{ const L = Math.max(t[st][s], t[st][s + 2]) - 6; return L < 1 ? -1 : cls(L, st); }));
  if(!c) return O===null ? { who:null, k:"par", imp:0 } : out(O, "passed out");
  const cc = cls(c.level, c.strain);
  if(O===null || side===O){
    if(ddT < c.level + 6) return out(side, cc >= 2 ? "slam down" : cc ? "game down" : "partscore down");
    const mc = maxCls(side);
    if(cc < mc) return out(side, mc >= 2 ? "missed slam" : "missed game");
    return out(side, lossFor(side) > 0 ? "wrong contract" : "par");
  }
  return lossFor(O) > 0 ? out(O, "outbid") : out(side, lossFor(side) > 0 ? "over-competed" : "par");
}

const USAGE = `Options: --only KEYS --deals N --threads N --minutes M --seed N --part N --old FILE --save 1|0 --out FILE --o vul:1,par:1,budget:N --merge DIR --check (keys: ${VARIANTS.map(x=> x.key).join(", ")}, each optionally as KEY.old)`;
function opts(){
  const o = { only:"", deals:200, threads:Math.max(1, cpus().length - 1), minutes:0, seed:0, part:0, vul:1, par:1, budget:0, old:"", save:1, out:"", merge:"", o:"", check:0 };
  const text = ["only", "old", "out", "merge", "o"], a = process.argv.slice(2);
  for(let i=0;i<a.length;i++){
    const k = a[i].replace(/^--/, "");
    if(k==="check"){ o.check = 1; continue; }
    if(!(k in o) || a[i+1]==null) throw new Error(USAGE);
    o[k] = text.includes(k) ? a[++i] : Number(a[++i]);
  }
  for(const p of o.o.split(",").map(x=> x.trim()).filter(Boolean)){
    const [k, v] = p.split(":");
    if(!["vul", "par", "budget", "seed"].includes(k) || v==null) throw new Error("--o takes vul, par, budget and seed, as key:value pairs");
    o[k] = Number(v);
  }
  if(!o.merge && !o.check && !o.only) throw new Error(USAGE);
  if(!(o.deals >= 1) || !(o.threads >= 1) || !(o.minutes >= 0) || !(o.budget===0 || o.budget >= 1000) || !(o.seed >= 0) || !(o.part >= 0) || ![0, 1].includes(o.vul) || ![0, 1].includes(o.par) || ![0, 1].includes(o.save))
    throw new Error("--deals and --threads take positive numbers, budget 0 (none) or 1000 or more; --minutes, --seed and --part zero or more; vul, par and --save 1 or 0.");
  return o;
}
function variants(only, old){
  const vs = only.split(",").map(k=> k.trim()).filter(Boolean).map(k=>{
    const [base, tag] = k.split("."), v = VARIANTS.find(x=> x.key===base);
    if(!v || (tag && tag!=="old")) throw new Error(`--only takes keys from ${VARIANTS.map(x=> x.key).join(", ")}, each optionally as KEY.old`);
    if(tag && !old) throw new Error(`${k} plays the old engine: give --old FILE`);
    return { key:k, level:v.level, persona:v.persona || null, over:v.cfg, bid:v.bid || null, eng:tag ? "old" : "new", what:(tag ? "old engine: " : "") + v.what };
  });
  if(!vs.length || new Set(vs.map(v=> v.key)).size!==vs.length) throw new Error("--only takes one or more different variant keys, the reference first");
  return vs;
}

function main(){
  const o = opts();
  if(o.merge) return merge(o);
  if(o.check) return check(o);
  const vs = variants(o.only, o.old), src = { new:engineSrc(readFileSync(PAGE, "utf8")), old:o.old ? engineSrc(readFileSync(o.old, "utf8")) : null };
  o.seed ||= webcrypto.getRandomValues(new Uint32Array(1))[0] || 1;
  // Each variant's settings as its engine ships them, for the report; this also fails fast on an engine that won't load.
  const E = { new:load(src.new, console, { fn:Math.random }) };
  if(src.old) E.old = load(src.old, console, { fn:Math.random });
  vs.forEach(v=>{
    if(v.bid && !E[v.eng].BR_BID) throw new Error(`${v.key} changes the bidding, but that index.html has no BR_BID`);
    v.cfg = { ...E[v.eng].BR_BOT[v.level], ...v.over, ...(v.bid ? { bid:v.bid } : {}) };
  });
  const ups = vs.length===1 ? [[0, 0]] : vs.slice(1).map((_, j)=> [j + 1, 0]), jobs = [];
  for(let k=0;k<o.deals;k++) for(const [a, b] of ups) jobs.push({ i:o.part * 1000000 + k, a, b });
  const res = [], cost = vs.map(blank), t0 = Date.now();
  let next = 0, busy = 0, done = false, paintAt = 0, outAt = Date.now(), pool = [];
  const snap = ()=> ({ lab:"bridge", o:{ deals:o.deals, seed:o.seed, vul:o.vul, par:o.par, budget:o.budget, part:o.part, old:o.old },
    vs:vs.map(({ key, what, cfg, eng })=> ({ key, what, cfg, eng })), res, cost, ms:Date.now() - t0, planned:jobs.length });
  const finish = ()=>{
    if(done) return;
    done = true;
    pool.forEach(w=> w.terminate());
    const run = snap();
    if(o.out) writeFileSync(o.out, JSON.stringify(run));
    const text = report(run);
    console.log("\n" + text);
    if(o.save && res.length) console.log(`\nSaved to ${save(text, "bridge-mac")}`);
    process.exit(0);
  };
  const send = w=>{
    if(next < jobs.length && !(o.minutes && Date.now() - t0 > o.minutes * 60000)){ busy++; w.postMessage(jobs[next++]); }
    else if(!busy) finish();
  };
  const wd = { src, vs:vs.map(({ key, level, persona, over, bid, eng })=> ({ key, level, persona, over, bid, eng })), o:{ seed:o.seed, vul:o.vul, par:o.par, budget:o.budget } };
  pool = Array.from({ length:Math.min(o.threads, jobs.length) }, ()=>{
    const w = new Worker(fileURLToPath(import.meta.url), { workerData:wd });
    w.on("message", ({ rec, st })=>{
      busy--;
      res.push(rec);
      st.forEach((s, j)=> STATS.forEach(k=>{ cost[j][k] = k==="slow" ? Math.max(cost[j][k], s[k]) : cost[j][k] + s[k]; }));
      // An Actions shard can be stopped by its timeout: every 5 minutes --out holds what's done, and the upload step sends it anyway.
      if(o.out && Date.now() - outAt > 300000){ outAt = Date.now(); writeFileSync(o.out, JSON.stringify(snap())); }
      if(Date.now() - paintAt > 5000){ paintAt = Date.now(); process.stdout.write(`\r${res.length} of ${jobs.length} deals · ${(res.length / ((Date.now() - t0) / 60000)).toFixed(1)} a minute   `); }
      send(w);
    });
    w.on("error", e=>{ console.error("\nA worker failed; stopping with what's done:", e); finish(); });
    return w;
  });
  process.on("SIGINT", finish);
  pool.forEach(send);
}

// A job: one deal, played at one table (one variant) or two (a North-South at the first, b at the second), then solved double dummy.
function worker(){
  const { src, vs, o } = workerData, rand = { fn:Math.random }, cur = { v:0 };
  let st = null;
  const con = { warn:()=>{ if(st) st[cur.v].errs++; }, error:()=>{ if(st) st[cur.v].errs++; }, log:()=>{} };
  const E = { new:load(src.new, con, rand) };
  if(src.old) E.old = load(src.old, con, rand);
  const R = E.new, V = vs.map((v, i)=> ({ ...v, i, E:E[v.eng], cfg:{ ...E[v.eng].BR_BOT[v.level], ...v.over }, base:E[v.eng].BR_BID ? { ...E[v.eng].BR_BID } : null }));
  // Each move sets its pair's bidding thresholds; explanations are cached by auction, so the cache goes whenever they change.
  const setBid = x=>{
    if(!x.base) return;
    const want = { ...x.base, ...(x.bid || {}) }, sig = JSON.stringify(want);
    if(x.E.sig===sig) return;
    Object.assign(x.E.BR_BID, want); x.E.brMemo.clear(); x.E.sig = sig;
  };
  const table = (deck, dealer, vul, who, i)=>{
    const T = R.brNew("chicago", [0, 1, 2, 3].map(s=> ({ name:"Bot " + s, bot:{ level:who[s & 1].level, persona:who[s & 1].persona } })));
    T.dealer = dealer;
    R.brDeal(T, deck);
    T.cur.vul = vul.slice();
    const gens = [0, 1, 2, 3].map(s=> seeded(o.seed, i, s, 0x9e3779b9));
    const safe = s=>{ const h = T.cur.hands[s], led = T.trick.length ? T.trick[0].c[1] : null; return h.find(c=> c[1]===led) || h[0]; };
    for(let m = 0; T.status==="play" && !T.deals.length; m++){
      if(m > 400) throw new Error("A table went past 400 moves");
      const s = T.turn, auc = T.phase==="auction", act = !auc && s===T.cur.dummy ? T.cur.declarer : s, x = who[act & 1], S = st[x.i];
      cur.v = x.i; rand.fn = gens[act]; x.E.BR_BOT[x.level] = x.cfg; setBid(x);
      const t0 = performance.now();
      let mv = null;
      try{ mv = auc ? x.E.brBotCall(T, s) : x.E.brBotCard(T, s); }catch(e){ S.errs++; }
      const dt = performance.now() - t0;
      S.ms += dt; S.moves++; S.slow = Math.max(S.slow, dt);
      try{ if(auc) R.brCall(T, s, mv || "P"); else R.brPlay(T, s, mv || safe(s)); }
      catch(e){ S.errs++; if(auc) R.brCall(T, s, "P"); else R.brPlay(T, s, safe(s)); }
    }
    return T.deals[0];
  };
  parentPort.on("message", ({ i, a, b })=>{
    st = vs.map(blank);
    const deck = dealOf(o.seed, i), dealer = i % 4, vul = o.vul ? VUL[BOARD_VUL[i % 16]] : VUL[0], tabs = [{ who:[V[a], V[b]] }];
    if(a!==b) tabs.push({ who:[V[b], V[a]] });
    for(const t of tabs) t.d = table(deck, dealer, vul, t.who, i);
    const bid = tabs.filter(t=> t.d.c).map(t=> [t.d.c.strain, t.d.c.by]), cap = o.budget || Infinity, t0 = performance.now();
    let dd = null, nodes = 0, full = false;
    for(const want of o.par ? [ALL, bid] : [bid]){
      try{ const r = ddTricks(tabs[0].d.hands, want, cap); dd = r.t; nodes += r.nodes; full = want===ALL; break; }
      catch(e){ if(!(e && e.budget)) throw e; nodes += cap; }
    }
    const score = R.brDealScore, ms = performance.now() - t0;
    const ns = d=> d.c ? (d.c.by & 1 ? -1 : 1) * score(d.c, d.tricks, vul[d.c.by & 1]) : 0;
    const nsDD = d=> d.c ? (d.c.by & 1 ? -1 : 1) * score(d.c, dd[d.c.strain][d.c.by], vul[d.c.by & 1]) : 0;
    const par = full ? parOf(dd, vul, score) : null, cats = [], off = [];
    for(const t of tabs){
      const c = t.d.c;
      if(c){
        const D = st[t.who[c.by & 1].i], F = st[t.who[1 - (c.by & 1)].i];
        D.decl++;
        if(t.d.tricks >= c.level + 6) D.made++;
        if(dd){ const x = t.d.tricks - dd[c.strain][c.by]; D.dt += x; D.dn++; F.ft -= x; F.fn++; }
      }
      if(par){
        const g = grade(dd, par, c, vul, score), a = t.d.auction, bid = !UNDER.includes(g.k);
        const li = g.who===null ? -1 : a.findLastIndex(e=> (e.s & 1)===g.who && (!bid || /^[1-7]/.test(e.call)));
        const ex = li < 0 ? null : (setBid(t.who[g.who]), t.who[g.who].E.brExplain(a, li)), r = g.who===null ? null : !ex ? "none" : ex.rule ? ex.rule.id : "natural " + a[li].call;
        cats.push({ v:g.who===null ? -1 : t.who[g.who].i, k:g.k, imp:g.imp, r });
        off.push(Math.abs(imp(par.score - nsDD(t.d))));
      }
    }
    const rec = { i, a, b, dd:!!dd, par:!!par, ms, nodes, cats, off };
    if(tabs.length===2){
      const [x, y] = tabs.map(t=> t.d);
      rec.tot = imp(ns(x) - ns(y));
      if(dd){ rec.bid = imp(nsDD(x) - nsDD(y)); rec.play = imp(ns(x) - nsDD(x) - (ns(y) - nsDD(y))); }
    }
    parentPort.postMessage({ rec, st });
  });
}

// The solver against the page's own exact solver (brDD) on random endings, four whole suits, par on two set tables, then full-deal timing.
function check(o){
  const E = load(engineSrc(readFileSync(PAGE, "utf8")), console, { fn:Math.random });
  if(!E.brDD) throw new Error("index.html has no brDD to check the solver against");
  let bad = 0, n = 0;
  const miss = m=>{ bad++; if(bad <= 8) console.log("✗ " + m); };
  const ns = (hs, st, l)=> ddSolver(masks(hs), st==="N" ? -1 : SUITS.indexOf(st), Infinity).solve(l, 7);
  const whole = [...SUITS].map(s=> [...RANKS].map(r=> r + s));
  const want = { C:[0, 0, 0, 0], D:[13, 13, 13, 13], H:[0, 0, 0, 0], S:[13, 13, 13, 13], N:[13, 0, 13, 0] };
  for(const st of STRAINS) for(let l=0;l<4;l++){ n++; const got = ns(whole, st, l); if(got!==want[st][l]) miss(`Whole suits, ${st}, ${SEATS[l]} leads: North-South ${got}, should be ${want[st][l]}`); }
  const f = seeded(o.seed || 20261210, 7, 11, 13), shuf = ()=>{ const d = DECK.slice(); for(let j=51;j>0;j--){ const k = Math.floor(f() * (j + 1)); [d[j], d[k]] = [d[k], d[j]]; } return d; };
  for(let k=0;k<240;k++){
    const m = 2 + k % 6, d = shuf(), hs = [0, 1, 2, 3].map(s=> d.slice(s * m, s * m + m));
    for(const st of STRAINS) for(let l=0;l<4;l++){
      n++;
      const a = ns(hs, st, l), b = E.brDD(hs, [], l, st, 0, { n:1e9, memo:new Map() });
      if(a!==b) miss(`${m} cards each, ${st}, ${SEATS[l]} leads: North-South ${a}, brDD ${b} · ${hs.map(h=> h.join(" ")).join(" / ")}`);
    }
  }
  const T1 = { C:[6, 7, 6, 7], D:[6, 7, 6, 7], H:[7, 6, 7, 6], S:[10, 3, 10, 3], N:[8, 5, 8, 5] };
  const T2 = { C:[5, 8, 5, 8], D:[4, 9, 4, 9], H:[6, 7, 6, 7], S:[10, 3, 10, 3], N:[7, 6, 7, 6] };
  const p1 = parOf(T1, [false, false], E.brDealScore).score, p2 = parOf(T2, [true, false], E.brDealScore).score;
  n += 2;
  if(p1!==420) miss(`Par, North-South making 4♠ alone: ${p1}, should be 420`);
  if(p2!==300) miss(`Par, 4♠ vulnerable against a 5♦ sacrifice two down: ${p2}, should be 300`);
  console.log(`Solver and par: ${n} checks, ${bad} wrong.`);
  console.log("Full deals, all 20 contracts (tricks for declarer N E S W):");
  for(let k=0;k<5;k++){
    const d = shuf(), hs = [0, 1, 2, 3].map(s=> d.slice(s * 13, s * 13 + 13)), t0 = performance.now(), r = ddTricks(hs, ALL, Infinity);
    console.log(`  ${((performance.now() - t0) / 1000).toFixed(2)}s, ${r.nodes} nodes · ${[...STRAINS].map(st=> st + " " + r.t[st].join(" ")).join(" · ")}`);
  }
  process.exit(bad ? 1 : 0);
}

// One report from a folder of shards (--out files of one setup), as GitHub Actions' merge job runs it.
function merge(o){
  const runs = readdirSync(o.merge).filter(f=> f.endsWith(".json")).map(f=> JSON.parse(readFileSync(join(o.merge, f), "utf8")));
  if(!runs.length) throw new Error(`No shard files (.json) in ${o.merge}`);
  const A = runs[0], same = r=> JSON.stringify([r.vs.map(v=> [v.key, v.cfg]), r.o.vul, r.o.par, r.o.budget]);
  if(runs.some(r=> r.lab!=="bridge" || same(r)!==same(A))) throw new Error("The shards don't share one setup (variants, vulnerability, par, budget).");
  const cost = A.vs.map((_, j)=> Object.fromEntries(STATS.map(k=> [k, runs.reduce((x, r)=> k==="slow" ? Math.max(x, r.cost[j][k]) : x + r.cost[j][k], 0)])));
  const text = report({ ...A, cost, res:runs.flatMap(r=> r.res), ms:Math.max(...runs.map(r=> r.ms)), planned:runs.reduce((x, r)=> x + r.planned, 0), shards:runs.length });
  console.log(text);
  if(o.save) console.log(`\nSaved to ${save(text, `bridge-actions${process.env.LAB_PART ? "-" + process.env.LAB_PART : ""}`)}`);
}

function save(text, where){
  const d = new Date(), p = x=> String(x).padStart(2, "0"), dir = new URL("../lab/reports/", import.meta.url), e = process.env;
  const base = `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${where}`;
  let file = new URL(base + ".txt", dir);
  for(let k=2; existsSync(file); k++) file = new URL(`${base}-${k}.txt`, dir);
  const head = e.GITHUB_SHA ? `GitHub Actions run ${e.GITHUB_RUN_NUMBER} · branch ${e.GITHUB_REF_NAME} · commit ${e.GITHUB_SHA.slice(0, 7)}` : `node tools/bridgelab.mjs ${process.argv.slice(2).join(" ")}`;
  try{ mkdirSync(dir, { recursive:true }); writeFileSync(file, `${head}\n\n${text}\n`); }
  catch(e){ return `nowhere (${e.code || e.message} writing ${fileURLToPath(dir)}): copy the report above`; }
  return fileURLToPath(file);
}

function report({ o, vs, res, cost, ms, planned, shards }){
  if(!res.length) return "No deals finished.";
  const pad = (s, w)=> String(s).padEnd(w), sg = x=> (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(2), pc = (x, y)=> Math.round(100 * x / Math.max(1, y)) + "%";
  const ci = a=> 1.96 * sdev(a) / Math.sqrt(Math.max(1, a.length)), solved = res.filter(r=> r.dd), lines = [];
  lines.push(`Bridge lab · ${vs.map(v=> v.key).join(", ")} · ${res.length}${res.length < planned ? ` of ${planned}` : ""} ${vs.length > 1 ? "deals, each played twice with the pairs swapped" : "deals, one table, the variant at every seat"} · ${o.vul ? "vulnerability by board" : "nobody vulnerable"}${shards ? ` · ${shards} shards` : ` · seed ${o.seed}`} · ${Math.round(ms / 60000)} min`);
  const pars = solved.filter(r=> r.par);
  lines.push(`Double dummy: ${o.par ? `${pars.length} of ${res.length} deals solved in all 20 contracts (par)` : "par off"}, ${solved.length - pars.length} in only the contracts bid, ${(mean(solved.map(r=> r.ms)) / 1000).toFixed(2)}s a deal${solved.length < res.length ? `; ${res.length - solved.length} went past ${o.budget} nodes and count in total only` : ""}.`);
  if(o.budget && (o.par ? pars.length : solved.length) < res.length) lines.push("Deals past the budget are the hard ones, so the figures that leave them out lean towards easy deals: run with --o budget:0.");
  if(vs.length > 1){
    lines.push("", `Each against ${vs[0].key}, IMPs a deal ±95% (clear when the range misses 0). Total: the real results. Bidding: both tables' contracts scored double dummy. Play: the rest.`);
    vs.forEach((v, j)=>{
      if(!j) return void lines.push(`  ${pad(v.key, 10)}${pad("reference", 72)}${v.what}`);
      const R = res.filter(r=> r.a===j), S = R.filter(r=> r.dd);
      const f = (n, a)=> pad(`${n} ${sg(mean(a))} ±${ci(a).toFixed(2)}${a.length > 1 && Math.abs(mean(a)) > ci(a) ? " clear" : ""}`, 24);
      lines.push(`  ${pad(v.key, 10)}${f("total", R.map(r=> r.tot))}${f("bidding", S.map(r=> r.bid))}${f("play", S.map(r=> r.play))}${v.what}`);
    });
  }
  lines.push("", "Each variant's own seats (declaring: tricks taken less double dummy's; defending: double dummy's less declarer's; higher is better):");
  vs.forEach((v, j)=>{
    const S = cost[j];
    lines.push(`  ${pad(v.key, 10)}declared ${S.decl}, made ${pc(S.made, S.decl)} · declaring ${sg(S.dt / Math.max(1, S.dn))} · defending ${sg(S.ft / Math.max(1, S.fn))} · ${(S.ms / Math.max(1, S.moves)).toFixed(1)} ms a move, slowest ${S.slow.toFixed(0)}${S.errs ? ` · ${S.errs} engine errors` : ""}`);
    lines.push(`  ${pad("", 10)}${v.eng==="old" ? "old engine · " : ""}${JSON.stringify(v.cfg).replace(/"/g, "").replace(/,/g, ", ")}`);
  });
  if(o.par && pars.length){
    const tabs = pars.flatMap(r=> r.cats), off = pars.flatMap(r=> r.off), w = 16;
    lines.push("", "Bidding against par, double dummy: each table's contract, put on the pair the line names (tables, then IMPs lost on average):");
    lines.push(`  ${pad("", 16)}${pad("all tables", w)}${vs.map(v=> pad(v.key, w)).join("")}`);
    for(const k of CATS){
      const all = tabs.filter(c=> c.k===k);
      if(!all.length) continue;
      const cell = j=>{ const c = all.filter(x=> x.v===j); return !c.length ? "–" : k==="par" ? String(c.length) : `${c.length} · ${mean(c.map(x=> x.imp)).toFixed(1)}`; };
      lines.push(`  ${pad(k, 16)}${pad(`${all.length} (${pc(all.length, tabs.length)})`, w)}${vs.map((_, j)=> pad(cell(j), w)).join("")}`);
    }
    lines.push(`  IMPs from par a table, both pairs' auctions together: ${mean(off).toFixed(2)}`);
    lines.push("", "The rule that owned the pair's last bid (too high) or last call (too low), most often first:");
    for(const k of CATS.slice(1)){
      const c = tabs.filter(x=> x.k===k && x.r), n = {};
      if(!c.length) continue;
      c.forEach(x=>{ n[x.r] = (n[x.r] || 0) + 1; });
      lines.push(`  ${pad(k, 16)}${Object.entries(n).sort((p, q)=> q[1] - p[1]).slice(0, 5).map(([r, m])=> `${r} ${m}`).join(" · ")}`);
    }
    lines.push("Par is approximate: the stronger pair's best contract after one round of the other pair bidding on, or sacrificing doubled.");
  }
  lines.push("", "Engine errors are moves where a bot threw and the lab played safe: any is a bug. Slowest is the worst single move on this machine; cw-bot has about 2s of CPU a move.");
  return lines.join("\n");
}

if(isMainThread) main(); else worker();
