// est2's bid model (§17, Hard overnight candidates): plays Hard (V4P) games at each table size, fits every bid on bFeat of the bidder's dealt
// hand by least squares (a light ridge, the constant left free), and writes B_EST2 into index.html between its markers: per table size the
// weights (w), wd (twice the residual variance, as bWeight reads it), the residual sd and old bEst's sd on the same bids. Sizes not fitted keep theirs.
// node tools/estfit.mjs                                  2 to 7 players, 1500 games each
// node tools/estfit.mjs --players 4 --games 600 --write 0
import { writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { readPage, engineSource, loadEngine, grab } from "./labengine.mjs";

const START = "// B_EST2 start", END = "// B_EST2 end";
const LABELS = ["constant", "cards", "aces", "bare kings", "kings", "short queens", "queens", "short jacks", "jacks", "long cards", "voids", "singletons", "longest suit"];
const tools = html=> new Function(`${["OL_RANKS", "BS", "bcInt", "bSuit", "bRank", "bEst", "bFeat", "B_EST2"].map(x=> grab(html, x)).join("\n")}\nreturn { bcInt, bEst, bFeat, B_EST2 };`)();

function opts(){
  const o = { players:"2,3,4,5,6,7", games:1500, first:10, threads:Math.max(1, cpus().length - 1), ridge:1, write:1 };
  const a = process.argv.slice(2);
  for(let i=0;i<a.length;i+=2){
    const k = a[i].replace(/^--/, "");
    if(!(k in o) || a[i+1]==null) throw new Error("Options: --players 2,3,4 --games N --first N --threads N --ridge X --write 1|0");
    o[k] = k==="players" ? a[i+1] : Number(a[i+1]);
  }
  o.sizes = o.players.split(",").map(Number);
  if(o.sizes.some(n=> !(n >= 2 && n <= 7)) || !(o.games >= 1) || !(o.first >= 1) || !(o.threads >= 1) || !(o.ridge >= 0) || ![0, 1].includes(o.write))
    throw new Error("--players takes sizes 2 to 7; --games, --first and --threads positive numbers; --ridge zero or more; --write 1 or 0.");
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

async function main(){
  const o = opts(), html = readPage(), src = engineSource(html), T = tools(html), out = { ...T.B_EST2 };
  if(T.bFeat([]).length!==LABELS.length) throw new Error("bFeat's features and this tool's LABELS differ: update LABELS.");
  for(const n of o.sizes){
    const t0 = Date.now(), per = Math.ceil(o.games / o.threads);
    const parts = await Promise.all(Array.from({length:o.threads}, ()=> new Promise((ok, no)=>{
      const w = new Worker(fileURLToPath(import.meta.url), { workerData:{ src, n, first:o.first, games:per } });
      w.once("message", m=>{ ok(m); w.terminate(); });
      w.once("error", no);
    })));
    const k = LABELS.length, A = Array.from({length:k}, (_,i)=> Array.from({length:k}, (_,j)=> parts.reduce((x,p)=> x + p.A[i][j], 0)));
    const b = Array.from({length:k}, (_,i)=> parts.reduce((x,p)=> x + p.b[i], 0)), [yy, old, N, errs] = ["yy", "old", "N", "errs"].map(q=> parts.reduce((x,p)=> x + p[q], 0));
    const w = solve(A.map((r,i)=> r.map((x,j)=> i===j && i ? x + o.ridge : x)), b);
    let ss = yy;
    for(let i=0;i<k;i++){ ss -= 2 * w[i] * b[i]; for(let j=0;j<k;j++) ss += w[i] * A[i][j] * w[j]; }
    const v = Math.max(0, ss) / N, r4 = x=> Math.round(x * 1e4) / 1e4;
    out[n] = { w:w.map(r4), wd:r4(2 * v), sd:r4(Math.sqrt(v)), old:r4(Math.sqrt(old / N)), bids:N };
    console.log(`\n${n} players · ${per * o.threads} games, ${N} bids · ${Math.round((Date.now() - t0) / 1000)} s${errs ? ` · ${errs} engine errors (a bug)` : ""}`);
    console.log(`  residual sd ${out[n].sd} (old bEst ${out[n].old}) · wd ${out[n].wd}`);
    LABELS.forEach((l,i)=> console.log(`  ${l.padEnd(14)} ${w[i] >= 0 ? "+" : "−"}${Math.abs(w[i]).toFixed(3)}`));
  }
  const text = `const B_EST2 = ${JSON.stringify(out)};`;
  if(!o.write) return console.log("\n" + text);
  const i = html.indexOf(START), j = html.indexOf(END);
  if(i < 0 || j < i) throw new Error(`index.html has no ${START} … ${END} block.`);
  writeFileSync(new URL("../index.html", import.meta.url), html.slice(0, html.indexOf("\n", i) + 1) + text + "\n" + html.slice(j));
  console.log(`\nWrote B_EST2 for ${Object.keys(out).join(", ")} players into index.html.`);
}

// A worker: games of Hard (V4P: v 4, plain, no v4 object) at one table size, summing the normal equations of bid on bFeat.
function worker(){
  const { src, n, first, games } = workerData, T = tools(readPage()), errs = { n:0 };
  const E = loadEngine(src, { warn:()=>{ errs.n++; }, error:()=>{ errs.n++; }, log:()=>{} }, { fn:Math.random });
  const { v4, ...base } = E.BOT_CFG.hard;
  E.BOT_CFG.hard = { ...base, plain:true };
  const k = LABELS.length, A = Array.from({length:k}, ()=> Array(k).fill(0)), b = Array(k).fill(0);
  let yy = 0, N = 0, old = 0;
  for(let g=0; g<games; g++){
    const P = E.prNew(Array.from({length:n}, (_,i)=> ({ name:"Seat "+i, bot:{ persona:E.BOT_PERSONAS[i % E.BOT_PERSONAS.length], level:"hard", v:4 } })), first);
    while(P.status==="play"){
      const s = P.turn, bid = P.phase==="bid";
      E.prBotMove(P);
      if(!bid) continue;
      const h = P.cur.dealt[s].map(T.bcInt), f = T.bFeat(h), y = P.cur.bids[s], e = y - T.bEst(h, null, n);
      for(let i=0;i<k;i++){ b[i] += f[i] * y; for(let j=0;j<k;j++) A[i][j] += f[i] * f[j]; }
      yy += y * y; old += e * e; N++;
    }
  }
  parentPort.postMessage({ A, b, yy, old, N, errs:errs.n });
}

if(isMainThread) main().catch(e=>{ console.error(e.message || e); process.exit(1); }); else worker();
