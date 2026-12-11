// Euchre check (§33): index.html's own eu* referee and bots on set tricks, scripted deals and bot-only games. Node 18+ on the Mac.
// node tools/eutest.mjs
import { webcrypto } from "node:crypto";
import { grab, readPage } from "./labengine.mjs";

const NAMES = ["gmT", "bShuffle", "EU_RANKS", "EU_SAME", "EU_LV", "euSuit", "euPow", "euTop", "euLegal", "euDeck", "euPts", "euNew", "euDeal", "euNext", "euGo", "euBid",
  "euDiscard", "euPlay", "euEnd", "euAct", "euView", "euSee", "euSample", "euRoll", "euBury", "euBidSim", "euBotBid", "euBotDisc", "euBotPlay", "euAuto", "euBotMove"];
const html = readPage(), warns = [];
const P = new Function("crypto", "console", NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)(webcrypto, { ...console, warn:(...a)=> warns.push(a.map(String).join(" ")) });

let n = 0, fails = 0;
const eq = (what, got, want)=>{ n++; if(JSON.stringify(got)!==JSON.stringify(want)){ fails++; console.log(`✗ ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const refused = (what, f)=>{ n++; try{ f(); fails++; console.log(`✗ ${what}: the referee allowed it`); }catch{} };
const T = (...cs)=> cs.map((c, i)=> ({ s:i, c }));

eq("JD with hearts trumps", P.euSuit("JD", "H"), "H");
eq("JD with diamonds trumps", P.euSuit("JD", "D"), "D");
eq("JC with spades trumps", P.euSuit("JC", "S"), "S");
eq("JH with clubs trumps", P.euSuit("JH", "C"), "H");
eq("no trumps yet", P.euSuit("JD", null), "D");

eq("the left bower beats the ace of trumps", P.euTop(T("AH", "JD"), "H").s, 1);
eq("the right bower beats the left", P.euTop(T("JD", "JH"), "H").s, 1);
eq("the lowest trump beats the ace led", P.euTop(T("AC", "9S"), "S").s, 1);
eq("off-suit can't win", P.euTop(T("9C", "AD", "KC"), "H").s, 2);
eq("the left bower led is a trump lead", P.euTop(T("JD", "AD"), "H").s, 0);

eq("left bower led: follow trumps", P.euLegal(["AH", "KD", "9C"], T("JD"), "H"), ["AH"]);
eq("the left bower isn't its printed suit", P.euLegal(["JD", "9C"], T("KD"), "H"), ["JD", "9C"]);
eq("the left bower follows a trump lead", P.euLegal(["JD", "AD"], T("9H"), "H"), ["JD"]);
eq("on lead anything goes", P.euLegal(["JD", "AD"], [], "H"), ["JD", "AD"]);

eq("made with 3", P.euPts([3, 2], 0, false), [1, 0]);
eq("a march", P.euPts([5, 0], 2, false), [2, 0]);
eq("alone, all five", P.euPts([0, 5], 1, true), [0, 4]);
eq("alone with 4", P.euPts([4, 1], 0, true), [1, 0]);
eq("euchred", P.euPts([2, 3], 0, false), [0, 2]);
eq("euchred alone", P.euPts([3, 2], 3, true), [2, 0]);

const people = ()=> [0, 1, 2, 3].map(i=> ({ name:"P" + i, bot:null }));
function fix(M, dealer, hands, up){
  Object.assign(M.cur, { dealerIndex:dealer, hands:hands.map(h=> h.slice()), dealt:hands, up, kitty:[up], bids:[], round:1 });
  Object.assign(M, { phase:"bid1", turn:(dealer + 1) % 4, trick:[], trickNo:0 });
}
const H = [["JH", "AH", "KH", "QC", "9S"], ["JD", "AD", "9H", "TC", "AS"], ["QH", "TH", "KD", "QD", "KS"], ["AC", "KC", "JC", "JS", "QS"]];

let M = P.euNew(people(), {});
fix(M, 3, H, "TD");
refused("a call out of turn", ()=> P.euBid(M, 1, "pass"));
P.euBid(M, 0, "pass");
refused("naming a suit in round 1", ()=> P.euBid(M, 1, "call", "S"));
P.euBid(M, 1, "order", null, false);
eq("ordered up: the dealer buries", [M.phase, M.turn, M.cur.trumps, M.cur.hands[3].length], ["discard", 3, "D", 6]);
refused("burying a card not held", ()=> P.euDiscard(M, 3, "9H"));
P.euDiscard(M, 3, "TD");
eq("play starts left of the dealer", [M.phase, M.turn, M.cur.lead], ["play", 0, 0]);
P.euPlay(M, 0, "JH");
refused("a heart doesn't follow the left bower", ()=> P.euPlay(M, 1, "9H"));
P.euPlay(M, 1, "JD");
refused("a seat with trumps must follow", ()=> P.euPlay(M, 2, "QH"));
P.euPlay(M, 2, "KD");
P.euPlay(M, 3, "AC");
eq("the right bower takes it", [M.lastTrick.win, M.cur.tricks, M.turn], [1, [0, 1], 1]);

M = P.euNew(people(), { goal:5 });
fix(M, 0, H, "TD");
for(const s of [1, 2, 3, 0]) P.euBid(M, s, "pass");
eq("four passes: round 2 from the dealer's left", [M.phase, M.turn, M.cur.round], ["bid2", 1, 2]);
for(const s of [1, 2, 3]) P.euBid(M, s, "pass");
refused("a stuck dealer can't pass", ()=> P.euBid(M, 0, "pass"));
refused("the turned-down suit", ()=> P.euBid(M, 0, "call", "D"));
P.euBid(M, 0, "call", "C", false);
eq("named: play, no bury", [M.phase, M.turn, M.cur.trumps, M.cur.hands[0].length], ["play", 1, "C", 5]);

M = P.euNew(people(), { stick:false });
const d0 = M.cur.dealerIndex;
for(let i=0;i<8;i++) P.euBid(M, M.turn, "pass");
eq("eight passes throw it in", [M.dealNo, M.roundIdx, M.cur.dealerIndex, M.phase], [1, 0, (d0 + 1) % 4, "bid1"]);

M = P.euNew(people(), {});
fix(M, 2, H, "TD");
P.euBid(M, 3, "pass");
P.euBid(M, 0, "order", null, true);
eq("alone with the dealer as partner: no pick-up", [M.phase, M.cur.out, M.cur.hands[2].length, M.turn], ["play", 2, 5, 3]);
for(let k=0; k<15 && M.roundIdx===0; k++) P.euAuto(M, M.turn);
const R0 = M.rounds[0] || { tricks:[0, 0], plays:[] };
eq("alone: five tricks of three, the partner out", [M.rounds.length, R0.tricks[0] + R0.tricks[1], R0.plays.every(p=> p.cards.length===3), R0.plays.some(p=> p.cards.some(e=> e.s===2))], [1, 5, true, false]);

M = P.euNew(people(), {});
const V = P.euView(M, 0);
eq("a view shows only your hand", [V.hand.length, "hands" in V, V.legal.length, V.disc], [5, false, 0, null]);

for(const lv of ["easy", "medium", "hard"]) for(const o of [{}, { goal:5 }, { stick:false }]){
  for(let g=0; g<(lv==="hard" ? 3 : 10); g++){
    let G = P.euNew([0, 1, 2, 3].map(i=> ({ name:"Bot " + i, bot:{ level:lv } })), o), k = 0;
    while(G.status==="play"){
      if(++k > 5000) throw new Error(`Euchre ${lv} ${JSON.stringify(o)}: the game didn't finish`);
      G = JSON.parse(JSON.stringify(G));
      if(k % 9===4) P.euAuto(G, G.turn); else P.euBotMove(G);
      JSON.stringify(P.euView(G, k % 4));
    }
    const t = [0, 1].map(x=> G.rounds.reduce((a, r)=> a + r.pts[x], 0));
    eq(`${lv} ${JSON.stringify(o)}: totals are the hands' sum`, t, G.scores);
    eq(`${lv} ${JSON.stringify(o)}: one side reached the goal`, Math.max(...G.scores) >= G.o.goal && Math.min(...G.scores) < G.o.goal, true);
  }
}
eq("no bot fell back to safe play", warns, []);
console.log(`${n - fails} of ${n} checks passed.`);
process.exit(fails ? 1 : 0);
