// The fitted bid and trump-call models (§17, est2, est3, ftr): plays Hard games at each table size and fits, from every bid and trump
// call, B_EST2 (a bid on bFeat of the dealt hand) and B_EST3 (a bid on bFeat3: the hand plus its context) by least squares with a light
// ridge (the constant left free), and B_CALL (a conditional logit on bCallF's five calls, by Newton's method). Writes what it fitted into
// index.html between the B_EST markers, keyed by table size plus --slot; everything else in them is kept.
// node tools/estfit.mjs                                     every model, 2 to 7 players, 1500 games each, bidders V4P
// node tools/estfit.mjs --models est3,call --players 4
// node tools/estfit.mjs --models est2,est3 --cfg '{"est3":1}' --slot r --players 4     a refit on est3 bidders, read through eslot "r"
import { writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { readPage, engineSource, loadEngine, grab } from "./labengine.mjs";

const START = "// B_EST start", END = "// B_EST end", CODES = "NSHDC";
const L2 = ["constant", "cards", "aces", "bare kings", "kings", "short queens", "queens", "short jacks", "jacks", "long cards", "voids", "singletons", "longest suit"];
const L3 = [...L2, "position", "room a seat", "hooked dealer", "behind leader", "last hands", "aces × size", "kings × size"];
const LC = ["suit length", "suit ace", "suit king", "suit queen", "suit jack", "length × over", "no trumps", "NT aces", "NT kings", "NT longest", "NT over"];
const tools = html=> new Function(`${["OL_RANKS", "BS", "bcInt", "bSuit", "bRank", "bEst", "bBestTrump", "bFeat", "bFeat3", "bCallF", "B_EST2", "B_EST3", "B_CALL"].map(x=> grab(html, x)).join("\n")}\nreturn { bcInt, bEst, bBestTrump, bFeat, bFeat3, bCallF, B_EST2, B_EST3, B_CALL };`)();

function opts(){
  const o = { players:"2,3,4,5,6,7", games:1500, first:10, threads:Math.max(1, cpus().length - 1), ridge:1, write:1, models:"est2,est3,call", slot:"", cfg:"{}" };
  const a = process.argv.slice(2), text = ["players", "models", "slot", "cfg"];
  for(let i=0;i<a.length;i+=2){
    const k = a[i].replace(/^--/, "");
    if(!(k in o) || a[i+1]==null) throw new Error("Options: --players 2,3,4 --games N --first N --threads N --ridge X --write 1|0 --models est2,est3,call --slot NAME --cfg JSON");
    o[k] = text.includes(k) ? a[i+1] : Number(a[i+1]);
  }
  o.sizes = o.players.split(",").map(Number);
  o.models = o.models.split(",").map(s=> s.trim());
  o.cfg = JSON.parse(o.cfg);
  if(o.sizes.some(n=> !(n >= 2 && n <= 7)) || !(o.games >= 1) || !(o.first >= 1) || !(o.threads >= 1) || !(o.ridge >= 0) || ![0, 1].includes(o.write)
    || !o.models.length || o.models.some(m=> !["est2", "est3", "call"].includes(m)) || !/^[a-z]*$/.test(o.slot))
    throw new Error("--players takes sizes 2 to 7; --games, --first and --threads positive numbers; --ridge zero or more; --write 1 or 0; --models some of est2, est3, call; --slot lower-case letters.");
  return o;
}

// Gaussian elimination with partial pivoting; a column with no pivot gets weight 0.
function solve(A, b){
  const k = b.length, M = A.map((r,i)=> [...r, b[i]]);
  for(let c=0;c<k;c++){
    let p = c;
    for(let r=c+1;r<k;r++) if(Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if(Math.abs(M[c][c]) < 1e-12) continue;
    for(let r=0;r<k;r++) if(r!==c){ const f = M[r][c] / M[c][c]; for(let j=c;j<=k;j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map((r,i)=> Math.abs(r[i]) < 1e-12 ? 0 : r[k] / r[i]);
}

const score = (X, w)=> X.map(x=> x.reduce((a,v,i)=> a + v * w[i], 0));
// A conditional logit: each decision's alternatives X (one feature row a call) and the one taken (y); Newton's method with a ridge.
function logit(D, d, ridge){
  let w = Array(d).fill(0);
  for(let it=0; it<30; it++){
    const g = Array(d).fill(0), H = Array.from({length:d}, ()=> Array(d).fill(0));
    for(const { X, y } of D){
      const u = score(X, w), top = Math.max(...u), e = u.map(v=> Math.exp(v - top)), t = e.reduce((a,b)=> a + b, 0), p = e.map(v=> v / t), mu = Array(d).fill(0);
      X.forEach((x,q)=> x.forEach((v,i)=>{ mu[i] += p[q] * v; }));
      for(let i=0;i<d;i++) g[i] += X[y][i] - mu[i];
      X.forEach((x,q)=>{ for(let i=0;i<d;i++){ const a = x[i] - mu[i]; if(a) for(let j=0;j<d;j++) H[i][j] += p[q] * a * (x[j] - mu[j]); } });
    }
    for(let i=0;i<d;i++){ g[i] -= ridge * w[i]; H[i][i] += ridge; }
    const step = solve(H, g);
    w = w.map((v,i)=> v + step[i]);
    if(Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  return w;
}

const sign = x=> (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(3), r4 = x=> Math.round(x * 1e4) / 1e4, pc = x=> Math.round(100 * x) + "%";

async function main(){
  const o = opts(), html = readPage(), src = engineSource(html), T = tools(html);
  const out = { est2:{ ...T.B_EST2 }, est3:{ ...T.B_EST3 }, call:{ ...T.B_CALL } };
  const k0 = { n:4, dealer:3, cards:1, settings:{}, tot:[0,0,0,0], left:0, lastHand:true };
  if(T.bFeat([]).length!==L2.length || T.bFeat3([], 0, [], k0).length!==L3.length || T.bCallF([], [], 1)[0].length!==LC.length)
    throw new Error("bFeat, bFeat3 or bCallF and this tool's labels differ: update the labels.");
  for(const n of o.sizes){
    const t0 = Date.now(), per = Math.ceil(o.games / o.threads), key = n + o.slot;
    const parts = await Promise.all(Array.from({length:o.threads}, ()=> new Promise((ok, no)=>{
      const w = new Worker(fileURLToPath(import.meta.url), { workerData:{ src, n, first:o.first, games:per, cfg:o.cfg } });
      w.once("message", m=>{ ok(m); w.terminate(); });
      w.once("error", no);
    })));
    const errs = parts.reduce((a,p)=> a + p.errs, 0);
    console.log(`\n${n} players${o.slot ? ` (slot ${o.slot})` : ""} · ${per * o.threads} games · ${Math.round((Date.now() - t0) / 1000)} s${errs ? ` · ${errs} engine errors (a bug)` : ""}`);
    for(const [m, L] of [["est2", L2], ["est3", L3]]){
      if(!o.models.includes(m)) continue;
      const k = L.length, S = parts.map(p=> p[m]);
      const A = Array.from({length:k}, (_,i)=> Array.from({length:k}, (_,j)=> S.reduce((x,s)=> x + s.A[i][j], 0)));
      const b = Array.from({length:k}, (_,i)=> S.reduce((x,s)=> x + s.b[i], 0)), [yy, old, N] = ["yy", "old", "N"].map(q=> S.reduce((x,s)=> x + s[q], 0));
      const w = solve(A.map((r,i)=> r.map((x,j)=> i===j && i ? x + o.ridge : x)), b);
      let ss = yy;
      for(let i=0;i<k;i++){ ss -= 2 * w[i] * b[i]; for(let j=0;j<k;j++) ss += w[i] * A[i][j] * w[j]; }
      const v = Math.max(0, ss) / N;
      out[m][key] = { w:w.map(r4), wd:r4(2 * v), sd:r4(Math.sqrt(v)), old:r4(Math.sqrt(old / N)), bids:N };
      console.log(`  ${m} · ${N} bids · residual sd ${out[m][key].sd} (old bEst ${out[m][key].old}) · wd ${out[m][key].wd}`);
      L.forEach((l,i)=> console.log(`    ${l.padEnd(14)} ${sign(w[i])}`));
    }
    if(o.models.includes("call")){
      const D = parts.flatMap(p=> p.calls), best = parts.reduce((a,p)=> a + p.best, 0), w = logit(D, LC.length, 0.1);
      const hit = D.filter(({ X, y })=>{ const u = score(X, w); return u.indexOf(Math.max(...u))===y; }).length;
      out.call[key] = { w:w.map(r4), hit:r4(hit / D.length), best:r4(best / D.length), calls:D.length };
      console.log(`  call · ${D.length} calls · the fitted model's likeliest call is the one made ${pc(hit / D.length)} of the time (bBestTrump ${pc(best / D.length)})`);
      LC.forEach((l,i)=> console.log(`    ${l.padEnd(14)} ${sign(w[i])}`));
    }
  }
  const text = `const B_EST2 = ${JSON.stringify(out.est2)};\nconst B_EST3 = ${JSON.stringify(out.est3)};\nconst B_CALL = ${JSON.stringify(out.call)};`;
  if(!o.write) return console.log("\n" + text);
  const i = html.indexOf(START), j = html.indexOf(END);
  if(i < 0 || j < i) throw new Error(`index.html has no ${START} … ${END} block.`);
  writeFileSync(new URL("../index.html", import.meta.url), html.slice(0, html.indexOf("\n", i) + 1) + text + "\n" + html.slice(j));
  console.log(`\nWrote ${o.models.join(", ")} for ${o.sizes.map(n=> n + o.slot).join(", ")} into index.html.`);
}

// A worker: Hard games (v 4, plain, no v4 object, plus --cfg) at one table size, summing each bid model's normal equations and keeping each
// trump call's alternatives.
function worker(){
  const { src, n, first, games, cfg } = workerData, T = tools(readPage()), errs = { n:0 };
  const E = loadEngine(src, { warn:()=>{ errs.n++; }, error:()=>{ errs.n++; }, log:()=>{} }, { fn:Math.random });
  const { v4, ...base } = E.BOT_CFG.hard;
  E.BOT_CFG.hard = { ...base, plain:true, ...cfg };
  const acc = k=> ({ A:Array.from({length:k}, ()=> Array(k).fill(0)), b:Array(k).fill(0), yy:0, old:0, N:0 }), M = { est2:acc(L2.length), est3:acc(L3.length) }, calls = [];
  const add = (S, f, y, e)=>{ for(let i=0;i<f.length;i++){ S.b[i] += f[i] * y; for(let j=0;j<f.length;j++) S.A[i][j] += f[i] * f[j]; } S.yy += y * y; S.old += e * e; S.N++; };
  let best = 0;
  for(let g=0; g<games; g++){
    const P = E.prNew(Array.from({length:n}, (_,i)=> ({ name:"Seat "+i, bot:{ persona:E.BOT_PERSONAS[i % E.BOT_PERSONAS.length], level:"hard", v:4 } })), first);
    while(P.status==="play"){
      const s = P.turn, ph = P.phase, bids = P.cur.bids.slice();
      E.prBotMove(P);
      if(ph==="play") continue;
      const h = P.cur.dealt[s].map(T.bcInt);
      if(ph==="bid"){
        const y = P.cur.bids[s], e = y - T.bEst(h, null, n);
        const k = { n, dealer:P.cur.dealerIndex, cards:P.cur.cards, settings:P.settings, tot:E.totals(E.prGame(P)), left:P.settings.startCards - 1 - P.roundIdx, lastHand:P.roundIdx===P.settings.startCards - 1 };
        add(M.est2, T.bFeat(h), y, e);
        add(M.est3, T.bFeat3(h, s, bids, k), y, e);
      } else if(ph==="trumps"){
        const y = CODES.indexOf(P.cur.trumps);
        calls.push({ X:T.bCallF(h, P.cur.bids, P.cur.cards), y });
        if(T.bBestTrump(h, n) + 1===y) best++;
      }
    }
  }
  parentPort.postMessage({ ...M, calls, best, errs:errs.n });
}

if(isMainThread) main().catch(e=>{ console.error(e.message || e); process.exit(1); }); else worker();
