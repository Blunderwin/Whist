// Bench check (§24 Bench, §10 Bot in their seat): plays cw-bot's benches as cw-bot runs them (state through JSON between 400ms slices), checks every game
// against index.html's Practice referee, and reports slice and move times.
// node tools/benchtest.mjs               2 Daily deals, each level played twice: the rerun must match
// node tools/benchtest.mjs --deals 100   100 Daily deals, each level once: average place and score, and head-to-heads on the same cards
// node tools/benchtest.mjs --games       the game bench: Hard bots at tables of 3 to 7, then a Hard seat against three Experts, each played twice: the rerun must match
// Reads the local supabase/functions/cw-bot/index.ts, so run it before redeploying. Node 18+ on the Mac.
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { engineSource } from "./labengine.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const ts = readFileSync(new URL("../supabase/functions/cw-bot/index.ts", import.meta.url), "utf8");
const a = ts.indexOf("// >>> whist engine"), b = ts.indexOf("async function bench(");
if(a < 0 || b < a) throw new Error("cw-bot/index.ts has no bench code after its whist engine");
const W = new Function("crypto", `${ts.slice(a, b)}\nreturn { benchDeal, benchStep, benchResult, gbenchResult };`)(webcrypto);
const L = new Function("crypto", `${engineSource(html)}\nreturn { prNew, prDeck, prBid, prTrumps, prPlay };`)(webcrypto);
const ST = { hook:true, bonus:10, botMs:10000, suits:4, awayMs:8000, turnMs:30000, addTricks:true, relaxLast:true, failTricks:true, startCards:10 };
const LV = ["hard", "medium", "easy"], at = process.argv.indexOf("--deals"), many = at > 0, N = many ? Math.max(1, +process.argv[at + 1] || 0) : 2;
const games = process.argv.includes("--games");

function run(level, B, done = W.benchResult){
  let S = W.benchDeal({ r:0, rounds:[] }, B), calls = 0, slice = 0, move = 0;
  while(!S.over){
    S = JSON.parse(JSON.stringify(S));
    calls++;
    const t0 = performance.now();
    while(!S.over && performance.now() - t0 < 400){
      const m0 = performance.now();
      W.benchStep(S, B, level);
      move = Math.max(move, performance.now() - m0);
    }
    slice = Math.max(slice, performance.now() - t0);
  }
  return { S, res:done(S, B), calls, slice, move };
}
function replay(S, B){
  const n = B.n || 4, P = L.prNew(Array.from({ length:n }, (_, i)=> ({ name:"Seat " + i })), +B.settings.startCards, { dealer:B.dealer, decks:B.decks });
  Object.assign(P.settings, B.settings);
  S.rounds.forEach((r, i)=>{
    if(JSON.stringify(P.cur.dealt)!==JSON.stringify(r.hands)) throw new Error(`hand ${i + 1}: dealt differently`);
    while(P.phase==="bid") L.prBid(P, P.turn, r.bids[P.turn]);
    if(P.turn!==r.trumpsBy) throw new Error(`hand ${i + 1}: seat ${r.trumpsBy} picked trumps, Practice says seat ${P.turn}`);
    L.prTrumps(P, P.turn, r.trumps);
    for(const t of r.plays) for(const e of t.cards){
      if(P.turn!==e.s) throw new Error(`hand ${i + 1}: seat ${e.s} played out of turn`);
      L.prPlay(P, e.s, e.c);
    }
    const R = P.rounds[i];
    if(!R || JSON.stringify(R.tricks)!==JSON.stringify(r.tricks)) throw new Error(`hand ${i + 1}: tricks ${r.tricks}, Practice says ${R && R.tricks}`);
  });
  if(P.status!=="done") throw new Error("the Practice replay didn't finish");
}
const ord = n=> n + (["th", "st", "nd", "rd"][n] || "th");
const board = (x, y)=> x.place!==y.place ? y.place - x.place : x.score - y.score;

let bad = 0, slow = 0;
if(games){
  const cases = [3, 4, 5, 6, 7].map(n=> Array(n).fill("hard")).concat([["hard", "expert", "expert", "expert"]]);
  for(let d = 0; d < cases.length; d++){
    const lv = cases[d], n = lv.length, start = Math.min(10, Math.floor(52 / n)), settings = { ...ST, startCards:start };
    const D = { n, dealer:d % n, settings, decks:Array.from({ length:start }, ()=> L.prDeck()) };
    const rounds = Array.from({ length:start }, (_, r)=>{ const x = W.benchDeal({ r, rounds:[] }, D); return { cards:x.cards, dealerIndex:x.dealer, hands:x.dealt }; });
    const G = { n, lv, seed:`g:test-${d}`, settings, rounds };
    try{
      const x = run("hard", G, W.gbenchResult), y = run("hard", G, W.gbenchResult);
      replay(x.S, D);
      if(JSON.stringify(x.S.rounds)!==JSON.stringify(y.S.rounds)) throw new Error(`a rerun differs: ${x.res.scores} then ${y.res.scores}`);
      if(x.res.hands.length!==start || x.res.scores.length!==n) throw new Error("the result has the wrong shape");
      slow = Math.max(slow, x.move);
      console.log(`${n} players${lv[1]!=="hard" ? ` v ${lv[1]}` : ""}, ${start} hands: ${x.res.scores.join(" / ")} · ${x.calls} calls · slowest slice ${x.slice.toFixed(0)}ms, move ${x.move.toFixed(0)}ms · referee and rerun OK`);
    }catch(e){
      bad++;
      console.log(`${n} players: FAILED: ${e.message}`);
    }
  }
}else{
  const got = Object.fromEntries(LV.map(l=> [l, []]));
  for(let d = 0; d < N; d++){
    const dealer = d % 4, B = { decks:Array.from({ length:10 }, ()=> L.prDeck()), dealer, settings:{ ...ST, daily:`test-${d}`, nextDealer:dealer } };
    const line = [];
    for(const lv of LV){
      try{
        const x = run(lv, B);
        replay(x.S, B);
        slow = Math.max(slow, x.move);
        if(!many){
          const y = run(lv, B);
          if(JSON.stringify(x.S.rounds)!==JSON.stringify(y.S.rounds)) throw new Error(`a rerun differs: ${x.res.place}/${x.res.score} then ${y.res.place}/${y.res.score}`);
          console.log(`deal ${d + 1} ${lv.padEnd(6)} came ${x.res.place} with ${x.res.score} · ${x.calls} calls · slowest slice ${x.slice.toFixed(0)}ms, move ${x.move.toFixed(0)}ms · referee and rerun OK`);
        }
        got[lv][d] = x.res;
        line.push(`${lv} ${ord(x.res.place)} ${x.res.score}`);
      }catch(e){
        bad++;
        console.log(`deal ${d + 1} ${lv}: FAILED: ${e.message}`);
      }
    }
    if(many) console.log(`deal ${String(d + 1).padStart(3)}  ${line.join(" · ")}`);
  }
  if(many){
    console.log(`\n${N} deals, each level in seat 0 against three Hard bots on the same cards. Slowest move ${slow.toFixed(0)}ms.`);
    for(const lv of LV){
      const r = got[lv].filter(Boolean), k = r.length || 1;
      console.log(`${lv.padEnd(6)} average place ${(r.reduce((s, x)=> s + x.place, 0) / k).toFixed(2)}, score ${(r.reduce((s, x)=> s + x.score, 0) / k).toFixed(1)}, 1st ${(100 * r.filter(x=> x.place===1).length / k).toFixed(0)}%`);
    }
    for(const [p, q] of [["hard", "medium"], ["medium", "easy"], ["hard", "easy"]]){
      const both = got[p].map((x, i)=> [x, got[q][i]]).filter(([x, y])=> x && y);
      const by = f=> [both.filter(([x, y])=> f(x, y) > 0).length, both.filter(([x, y])=> f(x, y)===0).length, both.filter(([x, y])=> f(x, y) < 0).length];
      const [bw, bt, bl] = by(board), [sw, st, sl] = by((x, y)=> x.score - y.score);
      console.log(`${p} against ${q}: board ${bw} better, ${bt} level, ${bl} worse · score alone ${sw} / ${st} / ${sl}`);
    }
  }
}
console.log(bad ? `${bad} failed.` : "All OK. The server is about 3x slower than the Mac: keep the slowest move under 100ms here.");
process.exitCode = bad ? 1 : 0;
