// Last Orders check (§27): index.html's own lo* referee and bots, on set values, scripted plays and bot-only matches. Node 18+ on the Mac.
// node tools/lotest.mjs
import { readFileSync } from "node:fs";

const NAMES = ["gmT", "bShuffle", "LO_COL", "LO_ALL", "loNum", "loTop", "loOnTable", "loVal", "loBest", "loPool", "loCanClaim", "loWon", "loEnd", "loClaims",
  "loCanPlay", "loMoves", "loNew", "loDeal", "loPlay", "loNext", "loNextRound", "loAct", "loView", "loAtLeast", "loEst", "loOdds", "loWinsWith", "LO_LV",
  "loBotPick", "loBotMove"];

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

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const S = new Function(NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)();

let n = 0, fails = 0;
const eq = (what, got, want)=>{
  n++;
  if(JSON.stringify(got)!==JSON.stringify(want)){ fails++; console.log(`✗ ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const refused = (what, f)=>{ n++; try{ f(); fails++; console.log(`✗ ${what}: the referee allowed it`); }catch{} };
const bots = lv=> [0, 1].map(i=> ({ name:"Bot " + i, bot:{ level:typeof lv==="function" ? lv(i) : lv || "medium" } }));
// A round with set hands and deck, seat 0 to play, every marker empty and open.
const table = (o = {})=>{
  const M = S.loNew(bots(), { expert:!!o.expert, rounds:o.rounds || 1 });
  Object.assign(M, { hands:[o.h0 || [], o.h1 || []], deck:o.deck || [], turn:0 });
  return M;
};

// What a three is worth: colour run, triple, flush, straight, high total; the order played doesn't matter.
[
  ["a colour run", ["1R", "2R", "3R"], 406], ["a colour run out of order", ["3R", "1R", "2R"], 406], ["a triple", ["5R", "5O", "5Y"], 315],
  ["a flush", ["1R", "5R", "9R"], 215], ["a straight", ["4R", "5O", "6Y"], 115], ["a high total", ["9R", "8O", "1Y"], 18]
].forEach(([what, cs, want])=> eq(what, S.loVal(cs), want));
eq("best from nothing: 7 8 9 in one colour", S.loBest([], 3, S.LO_ALL), 424);
eq("best from 1 2 red with the 3 red left", S.loBest(["1R", "2R"], 3, ["3R", "9G"]), 406);
eq("best from two 9s with a 9 left", S.loBest(["9R", "9O"], 3, ["9Y", "1G"]), 327);
eq("can't be finished", S.loBest(["1R"], 3, ["2R"]), -1);

// The deal.
const D = S.loNew(bots(), { rounds:1 }), all = [...D.hands.flat(), ...D.deck];
eq("6 each, 42 to draw, 54 cards once each, nine open markers", [D.hands[0].length, D.hands[1].length, D.deck.length, new Set(all).size, D.mk.length, D.mk.every(k=> k.owner==null)], [6, 6, 42, 54, 9, true]);
eq("the record holds the deal: hands off the front", [D.hist[0].deal.slice(0, 6), D.hist[0].deal.slice(6, 12)], [D.hands[0], D.hands[1]]);

// Moves the referee refuses.
const R = table({ h0:["1R"], h1:["2R"] });
R.mk[1].owner = 1; R.mk[2].side[0] = ["3O", "4O", "5O"];
refused("out of turn", ()=> S.loPlay(R, 1, "2R", 0));
refused("a card not in hand", ()=> S.loPlay(R, 0, "5R", 0));
refused("a claimed marker", ()=> S.loPlay(R, 0, "1R", 1));
refused("a full side", ()=> S.loPlay(R, 0, "1R", 2));
refused("no such marker", ()=> S.loPlay(R, 0, "1R", 9));

// A play draws from the back of the deck and hands the turn over; the best three possible claims at once.
const A = table({ h0:["9R", "1O"], h1:["2Y", "3Y"], deck:["4G", "5G"] });
A.mk[0].side = [["7R", "8R"], []];
S.loPlay(A, 0, "9R", 0);
eq("7 8 9 red claims at once (nothing can beat it)", [A.mk[0].owner, A.claimed, A.hands[0], A.deck.length, A.turn], [0, [{ m:0, s:0, at:1 }], ["1O", "5G"], 1, 1]);

// Claims: wait while the other side could still beat it; ties go to whoever finished first.
const C = table();
C.mk[1].side = [["1R", "2R", "3R"], []];
eq("a colour run of 1 2 3 waits while 7 8 9 is possible", S.loCanClaim(C, 1, 0), false);
C.mk[1].side[1] = ["4O", "5Y", "9G"];
eq("and claims once the other side is full and lower", S.loCanClaim(C, 1, 0), true);
C.mk[2].side = [["4R", "5O", "6Y"], ["4G", "5B", "6V"]]; C.mk[2].at = [3, 5];
eq("equal straights: the first to finish claims", [S.loCanClaim(C, 2, 0), S.loCanClaim(C, 2, 1)], [true, false]);
C.mk[3].side = [["9R", "9O", "9Y"], ["1G", "2G"]];
eq("a triple of 9s waits while 1 2 green could become a colour run", S.loCanClaim(C, 3, 0), false);
C.mk[4].side[1] = ["3G"];
eq("and claims once the 3 green is on the table", S.loCanClaim(C, 3, 0), true);

// Three markers in a row wins the round.
const T3 = table({ h0:["9R"], h1:["1O"] });
T3.mk[0].owner = 0; T3.mk[1].owner = 0; T3.mk[2].side = [["7R", "8R"], []];
S.loPlay(T3, 0, "9R", 2);
eq("three in a row: 5 points, the match of one round done", [T3.winner, T3.how, T3.results[0].pts, T3.scores, T3.status], [0, "three", [5, 0], [5, 0], "done"]);

// Five markers wins; the loser keeps a point a marker; the next round deals fresh.
const F = table({ h0:["9R", "1O"], h1:["2Y"], rounds:3 });
for(const m of [0, 2, 4, 6]) F.mk[m].owner = 0;
F.mk[1].owner = 1; F.mk[8].side = [["7R", "8R"], []];
S.loPlay(F, 0, "9R", 8);
eq("five markers: 5 points, the other side 1 for its marker", [F.how, F.results[0].held, F.results[0].pts, F.scores, F.status], ["five", [5, 1], [5, 1], [5, 1], "play"]);
refused("a play after the round is won", ()=> S.loPlay(F, 1, "2Y", 3));
S.loNextRound(F);
eq("the next round: fresh deal and markers, the other seat starts, scores kept", [F.round, F.hands[0].length, F.hands[1].length, F.mk.every(k=> k.owner==null && !k.side[0].length), F.winner, F.scores, F.turn, F.hist.length], [1, 6, 6, true, null, [5, 1], (F.first + 1) % 2, 2]);

// Expert: a side claims at the start of its own next turn, not as it plays.
const E = table({ expert:true, h0:["9R", "1O"], h1:["2Y", "3Y"], deck:["4G", "5G"] });
E.mk[0].side = [["7R", "8R"], []];
S.loPlay(E, 0, "9R", 0);
eq("Expert: not claimed on the play", E.mk[0].owner, null);
S.loPlay(E, 1, "2Y", 1);
eq("Expert: claimed when its turn comes round", [E.mk[0].owner, E.claimed], [0, [{ m:0, s:0, at:2 }]]);

// Nobody able to play: the round ends on markers held.
const P = table({ h1:["1O"] });
P.turn = 1; P.mk[5].owner = 1;
S.loPlay(P, 1, "1O", 0);
eq("both stuck: the round goes to the side holding more markers", [P.winner, P.how, P.results[0].held, P.results[0].pts], [1, "stall", [0, 1], [0, 5]]);
const P2 = table({ h1:["1O"] });
P2.turn = 1;
S.loPlay(P2, 1, "1O", 0);
eq("both stuck, markers level: a drawn round", [P2.winner, P2.results[0].pts], [-1, [0, 0]]);

// The online view turns the board so the viewer is side 0 and hides the other hand.
const V = table({ h0:["1R"], h1:["2R"] });
V.scores = [3, 7]; V.mk[0].side = [["5R"], ["6R"]]; V.mk[1].owner = 1;
const v = S.loView(V, 1);
eq("the view from seat 1", [v.hands, v.scores, v.mk[0].side, v.mk[1].owner, v.turn], [[["2R"], []], [7, 3], [["6R"], ["5R"]], 0, 1]);

// Bot-only matches through the referee, which throws on any illegal move; a bot that falls back to a safe move warns. Every card stays in one place.
const warn = console.warn, lvs = ["easy", "medium", "hard"], rate = { easy:[0, 0], medium:[0, 0], hard:[0, 0] };
let warned = 0, stuck = 0, crashed = 0, dupes = 0, badPts = 0, moves = 0;
console.warn = ()=>{ warned++; };
const t0 = Date.now();
for(let g = 0; g < 400; g++){
  const T = S.loNew(bots(i=> lvs[(g + i) % 3]), { expert:g % 2===1, rounds:[1, 3, 5][g % 3] });
  try{
    for(let m = 0; T.status==="play"; m++){
      if(m > 2000){ stuck++; break; }
      if(T.winner!=null){ S.loNextRound(T); continue; }
      S.loBotMove(T); S.loView(T, m % 2); moves++;
      const cs = [...T.hands.flat(), ...T.deck, ...T.mk.flatMap(k=> [...k.side[0], ...k.side[1]])];
      if(cs.length!==54 || new Set(cs).size!==54){ dupes++; break; }
    }
  }catch(e){ crashed++; if(crashed <= 5) console.log(`✗ bot match ${g}: ${e.message}`); }
  if(T.status==="done"){
    const sum = [0, 1].map(s=> T.results.reduce((a, r)=> a + r.pts[s], 0));
    const ok = T.results.length===T.rounds && sum[0]===T.scores[0] && sum[1]===T.scores[1] && T.results.every(r=> r.winner < 0 ? JSON.stringify(r.pts)===JSON.stringify(r.held) : r.pts[r.winner]===5 && r.pts[1 - r.winner]===r.held[1 - r.winner]);
    if(!ok) badPts++;
    for(const r of T.results) T.players.forEach((p, s)=>{ const x = rate[p.bot.level]; x[0] += r.winner===s ? 1 : r.winner < 0 ? .5 : 0; x[1]++; });
  }
}
console.warn = warn;
eq("bot matches: crashes", crashed, 0);
eq("bot matches: stuck or over 2000 moves", stuck, 0);
eq("bot moves the referee refused", warned, 0);
eq("a card lost or in two places", dupes, 0);
eq("results whose points don't add up", badPts, 0);
console.log(`${moves} bot moves in ${((Date.now() - t0) / 1000).toFixed(1)}s. Rounds won (a draw counts half): ${Object.entries(rate).map(([lv, [a, c]])=> `${lv} ${Math.round(100 * a / Math.max(1, c))}%`).join(", ")}`);

console.log(fails ? `${fails} of ${n} checks failed` : `All ${n} checks pass`);
process.exit(fails ? 1 : 0);
