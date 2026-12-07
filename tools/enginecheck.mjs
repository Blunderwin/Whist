// Engine check (§17, Local lab): plays the same seeded games on two copies of the bot engine, stops at the first move that differs, and
// times both. For any change meant to play identically, such as a speed-up.
// cp index.html /tmp/whist-base.html, change the engine, then: node tools/enginecheck.mjs --base /tmp/whist-base.html
// --base also takes a git ref (HEAD by default): that commit's index.html. --upto V checks only tables at version V or below, for a change
// gated to a later version.
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readPage, engineSource, loadEngine, seeded, seed } from "./labengine.mjs";

const o = { base:"HEAD", games:12, players:4, first:6, upto:9 }, a = process.argv.slice(2);
for(let i=0;i<a.length;i+=2){
  const k = a[i].replace(/^--/, "");
  if(!(k in o) || a[i+1]==null) throw new Error("Options: --base FILE|REF --games N --players 2-7 --first N --upto V");
  o[k] = k==="base" ? a[i+1] : Number(a[i+1]);
}
const baseHtml = existsSync(o.base) ? readFileSync(o.base, "utf8")
  : execFileSync("git", ["show", `${o.base}:index.html`], { cwd:fileURLToPath(new URL("..", import.meta.url)), encoding:"utf8", maxBuffer:1 << 28 });

// Tables it cycles through: every level, and V4's flags that reach bPolicy (patient, hold, cheap, read) or the bid search (spread, reply).
const TABLES = [
  { levels:["hard"], v:3, hard:{} },
  { levels:["hard"], v:4, hard:{ patient:true, hold:true, read:0.25 } },
  { levels:["hard"], v:4, hard:{ cheap:true, spread:true, reply:true } },
  { levels:["easy", "medium", "hard"], v:3, hard:{} },
  { levels:["expert", "hard"], v:3, hard:{} },
  { levels:["impossible", "hard"], v:3, hard:{} }
].filter(tb=> tb.v <= o.upto);

function side(html){
  const errs = { n:0 }, rand = { fn:Math.random };
  const E = loadEngine(engineSource(html), { warn:()=>{ errs.n++; }, error:()=>{ errs.n++; }, log:()=>{} }, rand);
  return { E, rand, errs, hard:{ ...E.BOT_CFG.hard }, ms:0 };
}
const A = side(baseHtml), B = side(readPage());

function play(S, g, tb, sd, decks){
  S.E.BOT_CFG.hard = { ...S.hard, ...tb.hard };
  S.rand.fn = seeded(...sd);
  const per = S.E.BOT_PERSONAS;
  const P = S.E.prNew(Array.from({length:o.players}, (_,i)=> ({ name:"Seat "+i, bot:{ persona:per[i % per.length], level:tb.levels[i % tb.levels.length], v:tb.v } })), o.first, { dealer:g, decks });
  const log = [];
  while(P.status==="play"){
    const t = performance.now();
    S.E.prBotMove(P);
    S.ms += performance.now() - t;
    log.push(JSON.stringify([P.roundIdx, P.phase, P.turn, P.cur.bids, P.cur.trumps, P.trick.map(e=> e.c), P.lastTrick && P.lastTrick.cards.map(e=> e.c)]));
  }
  return log;
}

let moves = 0;
for(let g=0; g<o.games; g++){
  const tb = TABLES[g % TABLES.length], sd = seed(), decks = Array.from({length:o.first}, ()=> A.E.prDeck()), run = S=> play(S, g, tb, sd, decks);
  let la, lb;
  if(g % 2){ lb = run(B); la = run(A); } else { la = run(A); lb = run(B); }
  const i = la.findIndex((s,j)=> s!==lb[j]);
  if(i >= 0 || la.length!==lb.length){
    const j = i >= 0 ? i : Math.min(la.length, lb.length);
    console.log(`\nGame ${g+1} (${tb.levels.join(", ")}, v${tb.v} ${JSON.stringify(tb.hard)}) differs at move ${j+1}:\n  base ${la[j] ?? "(game over)"}\n  new  ${lb[j] ?? "(game over)"}`);
    process.exit(1);
  }
  moves += la.length;
  process.stdout.write(`\rGame ${g+1} of ${o.games}: same moves   `);
}
console.log(`\nSame moves in all ${o.games} games (${moves} moves). Think time: base ${(A.ms/1000).toFixed(1)} s, new ${(B.ms/1000).toFixed(1)} s, ×${(A.ms/B.ms).toFixed(2)} speed.${A.errs.n + B.errs.n ? ` Engine errors: base ${A.errs.n}, new ${B.errs.n}.` : ""}`);
