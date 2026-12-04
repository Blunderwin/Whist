// Local Bot lab (§17, Local lab): one same-deals tournament between engine variants, played with index.html's own engine. Node 18+ on the Mac.
// node tools/botlab.mjs --games 15000 --players 4 --first 10 --threads 9 --only V1,V2.3,V2.5
import { readFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";

// Every variant is a Hard bot: v picks the engine's version gates, cfg overrides BOT_CFG.hard as index.html has it.
const VARIANTS = [
  { key:"V1",   v:1, cfg:{},             what:"Bots V1" },
  { key:"V2.1", v:2, cfg:{ fit:0 },      what:"own trump call only" },
  { key:"V2.2", v:2, cfg:{ own:false },  what:"play fit only" },
  { key:"V2.3", v:2, cfg:{},             what:"own call + play fit (live V2)" },
  { key:"V2.4", v:2, cfg:{ rs:4 },       what:"V2.3 + weighted resampling" },
  { key:"V2.5", v:2, cfg:{ exact:2000 }, what:"V2.3 + exact endings" }
];

const shuffle = a=>{ for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; };

// One top-level definition from index.html, by name: a function to its closing brace, a const to its semicolon.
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

// The engine as the page lab's workers get it (labWorkerURL's list), plus the deal (prNew) and the constants it reads.
function engineSource(){
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const m = html.match(/function labWorkerURL\(\)[\s\S]*?const fns = \[([^\]]*)\]/);
  if(!m) throw new Error("labWorkerURL's list of functions isn't in index.html");
  const names = ["OL_RANKS", "olRank", "BS", "bcInt", "bcStr", "bSuit", "bRank", "BOT_VERSION", "BOT_CFG", "BOT_PERSONAS", "DEFAULTS", "MAX_START_CARDS", "startCap", "prNew",
    ...m[1].split(",").map(s=> s.trim()).filter(Boolean)];
  return names.map(x=> grab(html, x)).join("\n");
}

function opts(){
  const o = { games:15000, players:4, first:10, threads:Math.max(1, cpus().length - 1), only:VARIANTS.map(x=> x.key).join(",") }, a = process.argv.slice(2);
  for(let i=0;i<a.length;i+=2){
    const k = a[i].replace(/^--/, "");
    if(!(k in o) || a[i+1]==null) throw new Error(`Options: --games N --players 2-7 --first N --threads N --only ${o.only}`);
    o[k] = k==="only" ? a[i+1] : Number(a[i+1]);
  }
  if(!(o.players >= 2 && o.players <= 7) || !(o.first >= 1) || !(o.games >= 2) || !(o.threads >= 1)) throw new Error("--players takes 2 to 7; --first, --games and --threads take positive numbers.");
  return o;
}

function main(){
  const o = opts(), src = engineSource();
  const vs = o.only.split(",").map(k=> VARIANTS.findIndex(x=> x.key===k.trim()));
  if(vs.length < 2 || vs.some(i=> i < 0) || new Set(vs).size!==vs.length) throw new Error(`--only takes two or more of ${VARIANTS.map(x=> x.key).join(", ")}`);
  const pairs = [];
  for(let i=0;i<vs.length;i++) for(let j=i+1;j<vs.length;j++) pairs.push([vs[i], vs[j]]);
  const per = Math.max(1, Math.round(o.games / 2 / pairs.length)), jobs = [];
  for(let r=0;r<per;r++) jobs.push(...shuffle(pairs.slice()));
  const res = [], cost = { ms:VARIANTS.map(()=> 0), moves:VARIANTS.map(()=> 0), errs:VARIANTS.map(()=> 0) }, t0 = Date.now();
  let next = 0, cards = o.first, done = false, paintAt = 0;
  const finish = ()=>{
    if(done) return;
    done = true;
    pool.forEach(w=> w.terminate());
    console.log("\n" + report(o, vs, pairs.length, res, cost, cards, Date.now() - t0, jobs.length));
    process.exit(0);
  };
  const send = w=>{ if(next < jobs.length) w.postMessage(jobs[next++]); else if(res.length >= jobs.length) finish(); };
  const pool = Array.from({length:Math.min(o.threads, jobs.length)}, ()=>{
    const w = new Worker(fileURLToPath(import.meta.url), { workerData:{ src, n:o.players, cards:o.first } });
    w.on("message", m=>{
      res.push(m); cards = m.cards;
      for(const k of ["ms", "moves", "errs"]) m[k].forEach((x,i)=>{ cost[k][i] += x; });
      if(Date.now() - paintAt > 5000){
        paintAt = Date.now();
        const rate = res.length * 2 / ((Date.now() - t0) / 60000);
        process.stdout.write(`\r${res.length*2} of ${jobs.length*2} games · ${Math.round(rate)} a minute · about ${Math.ceil((jobs.length - res.length) * 2 / rate)} min left   `);
      }
      send(w);
    });
    w.on("error", e=>{ console.error("\nA worker failed; stopping with what's done:", e); finish(); });
    return w;
  });
  pool.forEach(send);
  process.on("SIGINT", finish);
}

function report(o, vs, nPairs, res, cost, cards, ms, planned){
  if(!res.length) return "No games finished.";
  const K = vs.length, key = (a,b)=> a+"|"+b, by = {};
  for(const r of res) (by[key(r.a, r.b)] ||= []).push(r.d);
  const mean = a=> a.reduce((x,y)=> x+y, 0) / a.length;
  const marg = a=>{ if(a.length < 2) return NaN; const m = mean(a); return 1.96 * Math.sqrt(a.reduce((x,y)=> x + (y-m)**2, 0) / (a.length-1) / a.length); };
  const edge = (B, i, j, q)=>{ const a = B[key(i,j)], b = B[key(j,i)]; return a ? mean(a.map(d=> d[q])) : b ? -mean(b.map(d=> d[q])) : 0; };
  const ref = vs.includes(0) ? 0 : vs[0];
  // Least squares over a full round robin: each variant's average edge over the field, less the reference's.
  const rate = (B, q)=>{ const s = {}; for(const i of vs) s[i] = vs.reduce((a,j)=> a + (j===i ? 0 : edge(B, i, j, q)), 0) / K; const r = s[ref]; for(const i of vs) s[i] -= r; return s; };
  const R = [0, 1].map(q=> rate(by, q)), boot = [0, 1].map(()=> Object.fromEntries(vs.map(i=> [i, []])));
  for(let b=0;b<300;b++){
    const B = {};
    for(const k in by){ const a = by[k]; B[k] = a.map(()=> a[Math.floor(Math.random()*a.length)]); }
    [0, 1].forEach(q=>{ const s = rate(B, q); for(const i of vs) boot[q][i].push(s[i]); });
  }
  const band = (q, i)=>{ const a = boot[q][i].slice().sort((x,y)=> x-y); return (a[Math.floor(a.length*0.975)] - a[Math.floor(a.length*0.025)]) / 2; };
  const sg = x=> (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(1), pad = (s, w)=> String(s).padEnd(w);
  const refMs = cost.ms[ref] / Math.max(1, cost.moves[ref]), lines = [];
  lines.push(`Local lab · ${o.players} players, first hand ${cards} · Hard only · ${res.length*2}${res.length < planned ? ` of ${planned*2}` : ""} games, ${res.length} same-deals pairs, about ${Math.round(res.length / nPairs)} per match-up · ${Math.round(ms/60000)} min`);
  lines.push(`Ratings against ${VARIANTS[ref].key}, every match-up pooled (±95%). Clear only when a range misses 0.`);
  for(const i of vs.slice().sort((a,b)=> R[0][b] - R[0][a])){
    const per = cost.ms[i] / Math.max(1, cost.moves[i]);
    lines.push(`  ${pad(VARIANTS[i].key, 5)} ${pad(`${sg(R[0][i])} ±${band(0, i).toFixed(1)} pts a game`, 22)} ${pad(`${sg(R[1][i]*100)} ±${(band(1, i)*100).toFixed(1)} win share`, 24)} ${pad(`${per.toFixed(1)} ms a move (×${(per/refMs).toFixed(1)})`, 26)} ${cost.errs[i] ? cost.errs[i]+" engine errors · " : ""}${VARIANTS[i].what}`);
  }
  for(const [q, title, f] of [[0, "points a game", 1], [1, "points of win share", 100]]){
    lines.push("", `Head to head, row against column, ${title} (±95%):`);
    lines.push("       " + vs.map(j=> pad(VARIANTS[j].key, 14)).join(""));
    for(const i of vs) lines.push(pad(VARIANTS[i].key, 7) + vs.map(j=>{
      if(i===j) return pad("·", 14);
      const a = by[key(i,j)] || by[key(j,i)];
      if(!a) return pad("–", 14);
      const s = by[key(i,j)] ? 1 : -1, x = a.map(d=> d[q] * f * s);
      return pad(`${sg(mean(x))} ±${marg(x).toFixed(1)}`, 14);
    }).join(""));
  }
  lines.push("", "Engine errors are moves where the engine threw and prBotMove played safe: any at all is a bug.");
  return lines.join("\n");
}

// A job: one seating and one deck per hand, played twice with the two variants on alternate seats, then swapped.
function worker(){
  const { src, n, cards } = workerData, errs = VARIANTS.map(()=> 0);
  let cur = 0;
  const quiet = { warn:()=>{ errs[cur]++; }, error:()=>{ errs[cur]++; }, log:()=>{} };
  const E = new Function("crypto", "console", `${src}\nreturn { BOT_CFG, BOT_PERSONAS, prNew, prDeck, prBotMove, prGame, totals };`)(webcrypto, quiet);
  const cfgs = VARIANTS.map(x=> ({ ...E.BOT_CFG.hard, ...x.cfg }));
  parentPort.on("message", ([a, b])=>{
    const ms = VARIANTS.map(()=> 0), moves = VARIANTS.map(()=> 0), d = [0, 0];
    errs.fill(0);
    const per = shuffle(E.BOT_PERSONAS.slice()), dealer = Math.floor(Math.random()*n), decks = Array.from({length:cards}, ()=> E.prDeck());
    let dealt = cards;
    for(const flip of [false, true]){
      const seat = Array.from({length:n}, (_,i)=> (i % 2===0)!==flip ? a : b);
      const P = E.prNew(seat.map((x,i)=> ({ name:"Seat "+i, bot:{ persona:per[i % per.length], level:"hard", v:VARIANTS[x].v } })), cards, { dealer, decks });
      dealt = P.settings.startCards;
      while(P.status==="play"){
        cur = seat[P.turn]; E.BOT_CFG.hard = cfgs[cur];
        const t = performance.now(); E.prBotMove(P); ms[cur] += performance.now() - t; moves[cur]++;
      }
      const tot = E.totals(E.prGame(P)), top = Math.max(...tot), nw = tot.filter(x=> x===top).length;
      const side = f=>{ const s = [0, 0], c = [0, 0]; seat.forEach((x,i)=>{ const j = x===a ? 0 : 1; s[j] += f(i); c[j]++; }); return s[0]/c[0] - s[1]/c[1]; };
      d[0] += side(i=> tot[i]) / 2; d[1] += side(i=> tot[i]===top ? 1/nw : 0) / 2;
    }
    parentPort.postMessage({ a, b, d, ms, moves, errs:errs.slice(), cards:dealt });
  });
}

if(isMainThread) main(); else worker();
