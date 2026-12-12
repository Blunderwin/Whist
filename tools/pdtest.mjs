// President check (§28): index.html's own pd* referee and bots, on set plays, a scripted hand and bot-only games. Node 18+ on the Mac.
// node tools/pdtest.mjs
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const NAMES = ["gmT", "PD_RANKS", "PD_SUITS", "pdRank", "pdRw", "pdCards", "pdSort", "pdBest", "pdTitle", "pdName", "pdDeck", "pdGroups", "pdCheck", "pdNew", "pdDeal",
  "pdGive", "pdPlay", "pdPass", "pdCanGo", "pdNext", "pdClear", "pdEnd", "pdView", "PD_LV", "pdBotGive", "bShuffle", "pdRoll", "pdBotMC", "pdBotPlay", "pdDue", "pdBotMove"];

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
const P = new Function("crypto", NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)(webcrypto);

let n = 0, fails = 0;
const eq = (what, got, want)=>{
  n++;
  if(JSON.stringify(got)!==JSON.stringify(want)){ fails++; console.log(`✗ ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const refused = (what, f)=>{ n++; try{ f(); fails++; console.log(`✗ ${what}: the referee allowed it`); }catch{} };
const bots = (k, lv)=> Array.from({length:k}, (_, i)=> ({ name:"Bot " + i, bot:{ level:typeof lv==="function" ? lv(i) : lv } }));

// Plays: pdCheck against the play to beat (null on lead).
[
  ["lead a single", null, ["7C"], ""],
  ["lead four of a kind", null, ["9C", "9D", "9H", "9S"], ""],
  ["lead two ranks", null, ["9C", "TD"], "Play cards of one rank."],
  ["lead nothing", null, [], "Pick a card."],
  ["lead five cards", null, ["9C", "9D", "9H", "9S", "9C"], "That isn't a play."],
  ["a pair beats a lower pair", ["7C", "7D"], ["8H", "8S"], ""],
  ["2s beat aces", ["AC"], ["2D"], ""],
  ["a 4 beats a 3", ["3C"], ["4D"], ""],
  ["the same rank matches", ["7C"], ["7D"], ""],
  ["a lower rank doesn't beat", ["KC"], ["QD"], "Play the same or a higher rank, or pass."],
  ["an ace doesn't beat a 2", ["2C"], ["AD"], "Play the same or a higher rank, or pass."],
  ["a single can't beat a pair", ["7C", "7D"], ["8H"], "Play 2 cards, or pass."],
  ["a pair can't beat a single", ["7C"], ["8H", "8S"], "Play a single card, or pass."]
].forEach(([what, top, cs, want])=> eq(what, P.pdCheck(top && { s:1, cs:top }, cs), want));

eq("a whole deck", [P.pdDeck().length, new Set(P.pdDeck()).size], [52, 52]);
for(const k of [3, 4, 5, 6, 7]){
  const T = P.pdNew(bots(k, "easy"), 1), L = T.cur.hands.map(h=> h.length);
  eq(`${k} players: all 52 dealt, one more at most`, [L.reduce((a, b)=> a + b, 0), Math.max(...L) - Math.min(...L) <= 1, new Set(T.cur.hands.flat()).size], [52, true, 52]);
  eq(`${k} players: left of the dealer leads the first hand`, T.turn, (T.cur.dealerIndex + 1) % k);
}
eq("titles at 3", [0, 1, 2].map(k=> P.pdTitle(k, 3)), ["Landlord", "Punter", "Designated Driver"]);
eq("titles at 4", [0, 1, 2, 3].map(k=> P.pdTitle(k, 4)), ["Landlord", "Regular", "Lightweight", "Designated Driver"]);
eq("titles at 6", [0, 1, 2, 3, 4, 5].map(k=> P.pdTitle(k, 6)), ["Landlord", "Regular", "Local", "Punter", "Lightweight", "Designated Driver"]);
eq("titles at 7", [0, 1, 2, 3, 4, 5, 6].map(k=> P.pdTitle(k, 7)), ["Landlord", "Regular", "Local", "Punter", "Half Pint", "Lightweight", "Designated Driver"]);

// A scripted 4-player hand: seats that can't beat the pile pass themselves, the pile clears to the last to play, out seats are skipped, then the swap.
const M = P.pdNew(bots(4, "medium"), 2);
M.cur.hands = [["3C", "3D", "KC"], ["5C", "AC"], ["4C", "4D", "9C"], ["6C", "2C"]];
M.turn = 0;
P.pdPlay(M, 0, ["3C", "3D"]);
eq("a seat with nothing that beats the pile passes itself, logged auto", [M.turn, M.cur.passed[1], M.cur.ap[1], M.cur.log[1].auto], [2, true, true, true]);
refused("a single on a pair", ()=> P.pdPlay(M, 2, ["9C"]));
refused("out of turn", ()=> P.pdPlay(M, 3, ["6C"]));
P.pdPlay(M, 2, ["4C", "4D"]);
eq("all passed: the pile clears and the last to play leads", [M.trick.length, M.turn, M.trickNo], [0, 2, 1]);
eq("the cleared pile is held for the table", [M.lastTrick.win, M.lastTrick.cards.length], [2, 4]);
refused("passing on lead", ()=> P.pdPass(M, 2));
P.pdPlay(M, 2, ["9C"]);
eq("first out", M.cur.out, [2]);
P.pdPlay(M, 3, ["2C"]);
eq("a seat that went out is skipped; the 2 leads", [M.turn, M.trickNo], [3, 2]);
P.pdPlay(M, 3, ["6C"]);
eq("second out, the next seat with cards plays", [M.cur.out, M.turn], [[2, 3], 0]);
P.pdPlay(M, 0, ["KC"]);
const r0 = M.rounds[0];
eq("finishing order, the last seat holding cards last", r0.order, [2, 3, 0, 1]);
eq("points n−1 down to 0", r0.pts, [1, 0, 3, 2]);
eq("the hand's last pile is held, marked end", !!M.lastTrick.end, true);
eq("the second hand opens on the swap", [M.roundIdx, M.phase, M.turn], [1, "swap", null]);
eq("Scum's 2 went to the President, Vice-Scum's 1 to the Vice-President", M.cur.hands.map(h=> h.length), [12, 11, 15, 14]);
const sent = M.cur.swaps[0].cs;
eq("Scum gave their highest", sent.every(c=> M.cur.hands[1].every(x=> P.pdRank(x) <= P.pdRank(c))), true);
eq("the view: titles by seat", P.pdView(M).titles, ["Lightweight", "Designated Driver", "Landlord", "Regular"]);
refused("Scum has nothing to give back", ()=> P.pdGive(M, 1, M.cur.hands[1].slice(0, 2)));
refused("the President gives exactly 2", ()=> P.pdGive(M, 2, M.cur.hands[2].slice(0, 1)));
refused("no playing during the swap", ()=> P.pdPlay(M, 1, M.cur.hands[1].slice(0, 1)));
P.pdGive(M, 2, M.cur.hands[2].slice(0, 2));
eq("still swapping until the Vice-President gives", M.phase, "swap");
P.pdGive(M, 3, M.cur.hands[3].slice(0, 1));
eq("the gives land, Scum leads", [M.phase, M.turn], ["pd", 1]);
eq("13 each again", M.cur.hands.map(h=> h.length), [13, 13, 13, 13]);

// The last to play went out and everyone passed: the lead goes to the next seat with cards.
const Q = P.pdNew(bots(4, "medium"), 1);
Q.cur.hands = [["AC"], ["3C", "4C"], ["5C", "6C"], ["7C", "8C"]];
Q.turn = 0;
P.pdPlay(Q, 0, ["AC"]);
eq("lead after going out on the pile", [Q.cur.out, Q.turn], [[0], 1]);

// A match skips the next seat.
const Mk = P.pdNew(bots(4, "medium"), 1);
Mk.cur.hands = [["5C", "9C"], ["5D", "9D"], ["6C", "9H"], ["7C", "9S"]];
Mk.turn = 0;
P.pdPlay(Mk, 0, ["5C"]);
P.pdPlay(Mk, 1, ["5D"]);
eq("a matched single skips the next seat", [Mk.turn, Mk.cur.skip], [3, { s:1, who:2 }]);
const Md = P.pdNew(bots(4, "medium"), 1);
Md.cur.hands = [["4C", "4D", "9C"], ["4H", "4S", "9D"], ["6C", "6D", "9H"], ["7C", "7D", "9S"]];
Md.turn = 0;
P.pdPlay(Md, 0, ["4C", "4D"]);
P.pdPlay(Md, 1, ["4H", "4S"]);
eq("four of a rank burns the pile; the burner leads", [Md.cur.pile.length, Md.turn, Md.lastTrick.burn, Md.cur.skip], [0, 1, true, null]);
// No skip when the seat it would hit is the only other one still in: the rest passed, or only two hold cards.
const M2 = P.pdNew(bots(3, "medium"), 1);
M2.cur.hands = [["5C", "9C"], ["8D", "9D"], ["5D", "KC"]];
M2.turn = 0;
P.pdPlay(M2, 0, ["5C"]);
P.pdPass(M2, 1);
P.pdPlay(M2, 2, ["5D"]);
eq("a match with one other seat in doesn't skip it", [M2.turn, M2.cur.skip], [0, null]);
const Mt = P.pdNew(bots(3, "medium"), 1);
Mt.cur.hands = [[], ["5C", "9C"], ["5D", "KC"]];
Mt.cur.out = [0];
Mt.turn = 1;
P.pdPlay(Mt, 1, ["5C"]);
P.pdPlay(Mt, 2, ["5D"]);
eq("two left holding cards: a match doesn't skip", [Mt.turn, Mt.cur.skip], [1, null]);
const Ms = P.pdNew(bots(4, "medium"), 1);
Ms.cur.hands = [["5C", "9C"], ["5D", "9D"], ["6C", "9H"], ["3C", "4C"]];
Ms.turn = 0;
P.pdPlay(Ms, 0, ["5C"]);
P.pdPlay(Ms, 1, ["5D"]);
eq("after a skip, a seat that can't beat passes itself", [Ms.turn, Ms.cur.skip, Ms.cur.passed[2], Ms.cur.passed[3]], [0, { s:1, who:2 }, false, true]);

// At 3, only Scum and the President swap.
const M3 = P.pdNew(bots(3, "medium"), 2);
M3.cur.hands = [["3C"], ["4C", "5C"], ["6C", "7C"]];
M3.turn = 0;
P.pdPlay(M3, 0, ["3C"]);
P.pdPlay(M3, 1, ["4C"]);
P.pdPlay(M3, 2, ["6C"]);
P.pdPlay(M3, 2, ["7C"]);
eq("3 players: finishing order", M3.rounds[0].order, [0, 2, 1]);
eq("3 players: one swap, Scum to the President", [M3.phase, M3.cur.swaps.map(w=> [w.from, w.to, w.k])], ["swap", [[1, 0, 2], [0, 1, 2]]]);
eq("3 players: titles", P.pdView(M3).titles, ["Landlord", "Designated Driver", "Punter"]);

// Bot-only games through the referee, which throws on any illegal move; a bot that falls back to a safe move warns.
const warn = console.warn;
let warned = 0, stuck = 0, crashed = 0, hands = 0, badOrder = 0;
const share = { easy:[0, 0], medium:[0, 0], hard:[0, 0] }, lvs = ["easy", "medium", "hard"];
console.warn = ()=>{ warned++; };
const t0 = Date.now();
for(let g = 0; g < 400; g++){
  const k = 3 + g % 5, T = P.pdNew(bots(k, i=> lvs[(g + i) % 3]), 3);
  try{
    for(let m = 0; T.status==="play"; m++){
      if(m > 4000 || P.pdDue(T) < 0){ stuck++; break; }
      P.pdBotMove(T);
      P.pdView(T);
    }
  }catch(e){ crashed++; if(crashed <= 5) console.log(`✗ bot game ${g}: ${e.message}`); }
  for(const r of T.rounds){
    hands++;
    if(r.order.length!==k || new Set(r.order).size!==k) badOrder++;
    r.order.forEach((s, p)=>{ const a = share[T.players[s].bot.level]; a[0] += (k - 1 - p) / (k - 1); a[1]++; });
  }
}
console.warn = warn;
eq("bot games: crashes", crashed, 0);
eq("bot games: stuck with no bot to move", stuck, 0);
eq("bot moves the referee refused", warned, 0);
eq("finishing orders that aren't every seat once", badOrder, 0);
console.log(`${hands} bot hands in ${((Date.now() - t0) / 1000).toFixed(1)}s. Share of the points (0.5 is fair): ${Object.entries(share).map(([lv, [a, c]])=> `${lv} ${(a / Math.max(1, c)).toFixed(3)}`).join(", ")}`);

console.log(fails ? `${fails} of ${n} checks failed` : `All ${n} checks pass`);
process.exit(fails ? 1 : 0);
