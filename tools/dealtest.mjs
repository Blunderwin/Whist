// One recorded deal replayed (§17, Local lab): the seat under test (ME) is forced to each legal bid, the others bid as recorded, bots play every card.
// node tools/dealtest.mjs [me level] [runs] [rivals level]   e.g. node tools/dealtest.mjs impossible 30 hard
import { webcrypto } from "node:crypto";
import { readPage, engineSource } from "./labengine.mjs";

const DEAL = { dealer:3, bids:[1, 4, 0], cards:10,
  deck:"JS 2S 7S 7D 4D KH TD QC 9D QD 2H KC QH 2C 7H 5H 9C AH 5D TC 8C TS KS JC 6D 3H 8H 4H 8S JD 3S 2D 5C QS TH 6S 4S AS 6H AC 9S 6C 4C 3D AD JH 8D 3C 7C KD 9H 5S".split(" ") };
const ME = 3, PERS = ["nan", "professor", "shark", "professor"];
const [lvl = "hard", runsArg = "12", rivals = "hard"] = process.argv.slice(2), RUNS = Math.max(1, +runsArg | 0);

const E = new Function("crypto", "console", `${engineSource(readPage())}\nreturn { BOT_PERSONAS, prNew, prBid, prBotMove, prGame, totals };`)
  (webcrypto, { warn:()=>{}, error:console.error, log:()=>{} });
const per = k=> E.BOT_PERSONAS.find(p=> p.key===k);

function once(bid){
  const players = PERS.map((k, i)=> ({ name:"Seat "+i, bot:{ persona:per(k), level:i===ME ? lvl : rivals, v:4, human:i===ME } }));
  const P = E.prNew(players, DEAL.cards, { dealer:DEAL.dealer, decks:Array(DEAL.cards).fill(DEAL.deck) });
  while(!P.rounds.length){
    const s = P.turn;
    if(P.phase==="bid" && s!==ME) E.prBid(P, s, DEAL.bids[s]);
    else if(P.phase==="bid" && bid!=null) E.prBid(P, s, bid);
    else E.prBotMove(P);
  }
  const r = P.rounds[0], tot = E.totals(E.prGame(P));
  return { bid:r.bids[ME], trumps:r.trumps, tricks:r.tricks[ME], score:tot[ME], rest:(tot.reduce((a, b)=> a + b, 0) - tot[ME]) / 3 };
}

console.log(`Seat ${ME} played by ${lvl}, rivals ${rivals}, ${RUNS} runs a bid`);
console.log("bid   score  made  tricks  rivals  trumps / bids");
for(const bid of [0, 1, 2, 3, 4, 6, 7, null]){
  const t0 = Date.now(), xs = Array.from({ length:RUNS }, ()=> once(bid));
  const avg = f=> (xs.reduce((a, x)=> a + f(x), 0) / RUNS).toFixed(2), tally = f=> Object.entries(xs.reduce((m, x)=> (m[f(x)] = (m[f(x)] || 0) + 1, m), {})).map(([k, v])=> k + ":" + v).join(" ");
  console.log(`${String(bid ?? "bot").padEnd(5)} ${avg(x=> x.score).padStart(6)} ${(xs.filter(x=> x.bid===x.tricks).length / RUNS * 100).toFixed(0).padStart(4)}% ${avg(x=> x.tricks).padStart(6)} ${avg(x=> x.rest).padStart(7)}  ${tally(x=> x.trumps)}${bid==null ? " / " + tally(x=> x.bid) : ""}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
