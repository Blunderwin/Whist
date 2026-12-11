// Shithead check (§29): index.html's own sh* referee and bots, on set plays, scripted turns and bot-only games. Node 18+ on the Mac.
// node tools/shtest.mjs
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const NAMES = ["gmT", "OL_RANKS", "PD_RANKS", "PD_SUITS", "pdRw", "pdCards", "pdDeck", "pdName", "SH_K", "shRank", "shVal", "shSort", "shTop", "shGoes", "shCheck",
  "shGroups", "shNew", "shSwap", "shReady", "shSrc", "shFrom", "shCan", "shNext", "shOut", "shLay", "shPlay", "shTake", "shPick", "shFlip", "shView",
  "SH_LV", "shBotSwaps", "shBotPlay", "shDue", "shBotMove"];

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
const S = new Function("crypto", NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)(webcrypto);

let n = 0, fails = 0;
const eq = (what, got, want)=>{
  n++;
  if(JSON.stringify(got)!==JSON.stringify(want)){ fails++; console.log(`✗ ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const refused = (what, f)=>{ n++; try{ f(); fails++; console.log(`✗ ${what}: the referee allowed it`); }catch{} };
const bots = (k, lv)=> Array.from({length:k}, (_, i)=> ({ name:"Bot " + i, bot:{ level:typeof lv==="function" ? lv(i) : lv } }));
const pile = cs=> cs.map(([s, c], j)=> ({ s, c, j, i:0, k:1 }));
// A table past the swap with set rows; deck empty unless given.
const table = (k, rows, deck = [])=>{
  const M = S.shNew(bots(k, "medium"));
  for(let s=0;s<k;s++) S.shReady(M, s);
  Object.assign(M, { hands:rows.map(r=> r[0]), up:rows.map(r=> r[1] || []), down:rows.map(r=> r[2] || []), deck, trick:[], turn:0 });
  return M;
};

// What goes on what.
[
  ["a 7 on a 7", "7C", "7D", true], ["an 8 on a 7", "7C", "8D", false], ["a 6 on a 7", "7C", "6D", true], ["a 2 on a 7", "7C", "2D", true], ["a 10 on a 7", "7C", "TD", true],
  ["a 2 on an ace", "AC", "2D", true], ["a 10 on an ace", "AC", "TD", true], ["a 3 on a 2", "2C", "3D", true], ["anything on nothing", null, "3D", true]
].forEach(([what, top, c, want])=> eq(what, S.shGoes(top, c), want));
eq("mixed ranks", S.shCheck(null, ["7C", "8C"]), "Play cards of one rank.");
eq("lower", S.shCheck("9C", ["7C", "7D"]), "Play a 9 or higher, a 2 or a 10.");
eq("three of a rank on a lower", S.shCheck("5C", ["7C", "7D", "7H"]), "");

for(const k of [2, 3, 4, 5]){
  const M = S.shNew(bots(k, "easy")), all = [...M.hands.flat(), ...M.up.flat(), ...M.down.flat(), ...M.deck];
  eq(`${k} players: 3 down, 3 up, 3 in hand, the rest to draw`, [M.hands.every(h=> h.length===3), M.up.every(h=> h.length===3), M.down.every(h=> h.length===3), M.deck.length, new Set(all).size], [true, true, true, 52 - 9*k, 52]);
}

// The swap.
const W = S.shNew(bots(2, "medium")), h0 = W.hands[0][0], u0 = W.up[0][0];
S.shSwap(W, 0, h0, u0);
eq("a swap moves both cards", [W.hands[0].includes(u0), W.up[0].includes(h0)], [true, true]);
refused("a swap from someone else's cards", ()=> S.shSwap(W, 0, W.hands[1][0], W.up[0][0]));
refused("playing during the swap", ()=> S.shPlay(W, 0, [W.hands[0][0]]));
S.shReady(W, 0);
refused("a swap once ready", ()=> S.shSwap(W, 0, W.hands[0][0], W.up[0][0]));
S.shReady(W, 1);
eq("all ready: left of the dealer leads", [W.phase, W.turn], ["sh", (W.dealer + 1) % 2]);

// Drawing, a 10 burn, going again, picking up.
const M = table(3, [[["5C", "TD", "9C"], ["2C"], ["JC"]], [["6C", "6D", "KC"], ["QS"], ["JD"]], [["4C", "9D", "AC"], ["3S"], ["JH"]]], ["7S", "7H"]);
S.shPlay(M, 0, ["5C"]);
eq("draw back to 3", [M.hands[0].length, M.deck.length, M.turn], [3, 1, 1]);
refused("out of turn", ()=> S.shPlay(M, 2, ["8C"]));
S.shPlay(M, 1, ["6C", "6D"]);
eq("a pair draws one, the deck runs out", [M.hands[1].length, M.deck.length], [2, 0]);
refused("a 4 on a 6", ()=> S.shPlay(M, 2, ["4C"]));
refused("picking up with a card that goes", ()=> S.shPick(M, 2));
S.shPlay(M, 2, ["9D"]);
S.shPlay(M, 0, ["TD"]);
eq("a 10 burns, the same seat goes again", [M.trick.length, M.turn, M.lastTrick.burn, M.burns], [0, 0, true, 1]);
refused("picking up an empty pile", ()=> S.shPick(M, 0));
S.shPlay(M, 0, ["9C"]);
S.shPlay(M, 1, ["KC"]);
S.shPlay(M, 2, ["AC"]);
eq("nothing goes on an ace", S.shCan(M, 0), false);
S.shPick(M, 0);
eq("the pile goes to the hand, the next seat plays", [M.hands[0].length, M.trick.length, M.lastTrick.pick, M.turn], [4, 0, true, 1]);

// Four of a kind across plays burns.
const F = table(3, [[["4S", "9C"]], [["5C"]], [["6C"]]]);
F.trick = [{ s:1, c:"4C", j:0, i:0, k:2 }, { s:1, c:"4D", j:0, i:1, k:2 }, { s:2, c:"4H", j:1, i:0, k:1 }];
S.shPlay(F, 0, ["4S"]);
eq("the fourth 4 burns", [F.trick.length, F.turn, F.lastTrick.burn], [0, 0, true]);

// Face-up, then blind; a failed flip picks up; the last left holding cards is the Shithead.
const B = table(2, [[[], ["5C"], ["3C"]], [["6C", "KC"]]]);
B.trick = pile([[1, "4D"]]);
eq("hand gone: face-up cards", S.shView(B).src, "up");
refused("a flip before the face-up cards", ()=> S.shFlip(B, 0, 0));
S.shPlay(B, 0, ["5C"]);
eq("face-up gone: face-down", S.shView(B).src, "down");
S.shPlay(B, 1, ["KC"]);
refused("a face-down card can't be played as known", ()=> S.shPlay(B, 0, ["3C"]));
S.shFlip(B, 0, 0);
eq("a 3 flipped on a king picks up, the 3 with it", [B.hands[0].length, B.down[0].length, B.flip.ok, B.turn], [4, 0, false, 1]);
S.shPlay(B, 1, ["6C"]);
eq("out with nothing left: the game ends", [B.status, B.out, B.shithead], ["done", [1, 0], 0]);

const G = table(2, [[[], [], ["9C"]], [["3C", "4C"]]]);
G.trick = pile([[1, "5D"]]);
S.shFlip(G, 0, 0);
eq("a good flip plays and goes out", [G.status, G.shithead], ["done", 1]);

// Called at 500 plays: the seats still in finish by cards left, and the most is the Shithead.
const C = table(3, [[["5C", "9C"]], [["6C", "KC", "KD"]], [["4C"], ["QS"]]]);
C.plays = 499;
S.shPlay(C, 0, ["5C"]);
eq("500 plays: called, fewest cards first", [C.status, C.out, C.shithead, C.called], ["done", [0, 2, 1], 1, true]);

// A 7 holds the next play to 7 or lower; each 8 skips a seat.
const Lo = table(3, [[["7C", "9C"]], [["9D", "KD", "5D"]], [["9H", "KH"]]]);
S.shPlay(Lo, 0, ["7C"]);
eq("a 7: play goes on the same way, the tray says so", [Lo.turn, Lo.dir, Lo.fx.k], [1, 1, "low"]);
refused("a 9 on a 7", ()=> S.shPlay(Lo, 1, ["9D"]));
S.shPlay(Lo, 1, ["5D"]);
eq("a 5 on the 7, then the next must beat the 5", [Lo.turn, S.shGoes(S.shTop(Lo.trick), "4H"), S.shGoes(S.shTop(Lo.trick), "9H")], [2, false, true]);
const Sk = table(4, [[["8C", "8D", "9C"]], [["9D", "KD"]], [["9H", "KH"]], [["9S", "KS"]]]);
S.shPlay(Sk, 0, ["8C", "8D"]);
eq("two 8s skip two seats", [Sk.turn, Sk.fx.who], [3, [1, 2]]);

// Bot-only games through the referee, which throws on any illegal move; a bot that falls back to a safe move warns. Every card stays in one place.
const warn = console.warn, lvs = ["easy", "medium", "hard"], rate = { easy:[0, 0], medium:[0, 0], hard:[0, 0] };
let warned = 0, stuck = 0, crashed = 0, dupes = 0, badOut = 0, moves = 0;
console.warn = ()=>{ warned++; };
const t0 = Date.now();
for(let g = 0; g < 400; g++){
  const k = 2 + g % 4, T = S.shNew(bots(k, i=> lvs[(g + i) % 3]));
  try{
    for(let m = 0; T.status==="play"; m++){
      if(m > 5000 || S.shDue(T) < 0){ stuck++; break; }
      S.shBotMove(T); S.shView(T); moves++;
      const all = [...T.hands.flat(), ...T.up.flat(), ...T.down.flat(), ...T.deck, ...T.trick.map(e=> e.c)];
      if(new Set(all).size!==all.length){ dupes++; break; }
    }
  }catch(e){ crashed++; if(crashed <= 5) console.log(`✗ bot game ${g}: ${e.message}`); }
  if(T.status==="done"){
    if(T.out.length!==k || new Set(T.out).size!==k || T.out[k - 1]!==T.shithead) badOut++;
    T.players.forEach((p, s)=>{ const r = rate[p.bot.level]; r[0] += s===T.shithead ? 1 : 0; r[1] += 1 / k; });
  }
}
console.warn = warn;
eq("bot games: crashes", crashed, 0);
eq("bot games: stuck or over 5000 moves", stuck, 0);
eq("bot moves the referee refused", warned, 0);
eq("a card in two places", dupes, 0);
eq("finishing orders that aren't every seat once, Shithead last", badOut, 0);
console.log(`${moves} bot moves in ${((Date.now() - t0) / 1000).toFixed(1)}s. Shithead against a fair share (1.00 is fair, lower is better): ${Object.entries(rate).map(([lv, [a, c]])=> `${lv} ${(a / Math.max(1e-9, c)).toFixed(2)}`).join(", ")}`);

console.log(fails ? `${fails} of ${n} checks failed` : `All ${n} checks pass`);
process.exit(fails ? 1 : 0);
