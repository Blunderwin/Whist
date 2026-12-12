// Game lab (§32 Game Lab): same-deals match-ups between bot variants of Black Maria, President, Shithead, Cribbage, Last Orders and Euchre, played
// with index.html's own referees and bots. Node 18+.
// node tools/gamelab.mjs --game blackmaria --only BMH,BME,BMM               each against the first
// node tools/gamelab.mjs --game cribbage --only CBH,CBM --players 4 --o multi:1,goal:61
// node tools/gamelab.mjs --merge shards                                      one report from a folder of --out files (botlab.yml, game=)
// Every report is saved to lab/reports (--save 0 to skip).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { readPage, grab, seeded, seed, GM_NAMES, CB_NAMES } from "./labengine.mjs";

const GAMES = {
  blackmaria:{ name:"Black Maria", min:3, max:5, players:4, unit:"penalties saved", raw:"penalties", sign:-1, dp:1 },
  president:{ name:"President", min:3, max:7, players:4, unit:"points", raw:"points", sign:1, dp:2 },
  shithead:{ name:"Shithead", min:2, max:5, players:4, unit:"places", raw:"places above last", sign:1, dp:2 },
  cribbage:{ name:"Cribbage", min:2, max:4, players:2, unit:"pegs", raw:"pegs", sign:1, dp:1 },
  lastorders:{ name:"Last Orders", min:2, max:2, players:2, unit:"match points", raw:"match points", sign:1, dp:2 },
  euchre:{ name:"Euchre", min:4, max:4, players:4, unit:"points of margin", raw:"point margin", sign:1, dp:2 }
};

// A variant is a bot at its level; cfg overrides that level's row of the game's level table (BM_LV, PD_LV, SH_LV, CB_LV, LO_LV) before each
// of its moves.
const VARIANTS = [
  { key:"BME", game:"blackmaria", level:"easy", cfg:{}, what:"Black Maria Easy as shipped: 20 play / 6 pass samples" },
  { key:"BMM60", game:"blackmaria", level:"medium", cfg:{ play:60, pass:30 }, what:"Black Maria Medium at 60 / 30" },
  { key:"BMMS", game:"blackmaria", level:"medium", cfg:{ smart:true }, what:"Black Maria Medium with smart rollouts" },
  { key:"BMM", game:"blackmaria", level:"medium", cfg:{}, what:"Black Maria Medium as shipped: 60 / 30" },
  { key:"BMH", game:"blackmaria", level:"hard", cfg:{}, what:"Black Maria Hard as shipped: 120 / 120, smart rollouts on one stream a sample, 400ms budget" },
  { key:"BMHU", game:"blackmaria", level:"hard", cfg:{ ms:0 }, what:"Black Maria Hard with no time budget" },
  { key:"BMH60", game:"blackmaria", level:"hard", cfg:{ play:60, pass:15 }, what:"Black Maria Hard at half the samples" },
  { key:"BMH240", game:"blackmaria", level:"hard", cfg:{ play:240, pass:60 }, what:"Black Maria Hard at twice the samples" },
  { key:"BMHP", game:"blackmaria", level:"hard", cfg:{ pass:120 }, what:"Black Maria Hard with 4x the pass samples" },
  { key:"BMHP60", game:"blackmaria", level:"hard", cfg:{ pass:60 }, what:"Black Maria Hard with 2x the pass samples" },
  { key:"BMHP240", game:"blackmaria", level:"hard", cfg:{ play:240, pass:120 }, what:"Black Maria Hard at 2x play and 4x pass samples" },
  { key:"BME12", game:"blackmaria", level:"easy", cfg:{ play:12, pass:4 }, what:"Black Maria Easy at 12 / 4" },
  { key:"BME20", game:"blackmaria", level:"easy", cfg:{ play:20, pass:6 }, what:"Black Maria Easy at 20 / 6" },
  { key:"BMHS", game:"blackmaria", level:"hard", cfg:{ smart:true }, what:"Black Maria Hard with rule-guided rollouts" },
  { key:"BMHSO", game:"blackmaria", level:"hard", cfg:{ smart:true, opass:true }, what:"BMHS with the others passing their costliest cards" },
  { key:"BMHSP", game:"blackmaria", level:"hard", cfg:{ smart:true, opass:true, pass:60 }, what:"BMHSO with 2x the pass samples" },
  { key:"BMHT", game:"blackmaria", level:"hard", cfg:{ smart:true, opass:true, play:2000, pass:500, ms:100 }, what:"BMHSO on a 100ms budget a move" },
  { key:"PDE", game:"president", level:"easy", cfg:{}, what:"President Easy as shipped: leads whole ranks, passes 8%" },
  { key:"PDHK4", game:"president", level:"hard", cfg:{ keep2:4 }, what:"President Hard keeping 2s while over 4 cards" },
  { key:"PDHK0", game:"president", level:"hard", cfg:{ keep2:0 }, what:"President Hard that never keeps 2s back" },
  { key:"PDHE0", game:"president", level:"hard", cfg:{ end2:false }, what:"President Hard without the 2s-to-keep-the-lead play" },
  { key:"PDE15", game:"president", level:"easy", cfg:{ pass:.15 }, what:"President Easy passing 15% of the time" },
  { key:"PDM", game:"president", level:"medium", cfg:{}, what:"President Medium as shipped" },
  { key:"PDH", game:"president", level:"hard", cfg:{}, what:"President Hard as shipped: Monte Carlo over 120 deals, 800ms budget, PDHR's rules in the rollouts" },
  { key:"PDH0", game:"president", level:"hard", cfg:{ hold:0 }, what:"President Hard that never passes to keep a set" },
  { key:"PDH0K", game:"president", level:"hard", cfg:{ hold:0, keep2:6 }, what:"President Hard: never holds a set, keeps 2s while over 6 cards" },
  { key:"PDM2", game:"president", level:"medium", cfg:{ end2:true }, what:"President Medium leading 2s with two ranks left" },
  { key:"PDEP", game:"president", level:"easy", cfg:{ pass:.3 }, what:"President Easy passing 30% of the time" },
  { key:"PDHB", game:"president", level:"hard", cfg:{ hold:0, boss:true }, what:"President Hard counting cards: boss plays to run out" },
  { key:"PDHBK", game:"president", level:"hard", cfg:{ hold:0, keep2:6, boss:true }, what:"PDHB keeping 2s while over 6 cards" },
  { key:"PDE0", game:"president", level:"easy", cfg:{ pass:0 }, what:"President Easy that never passes by chance" },
  { key:"PDES", game:"president", level:"easy", cfg:{ single:false }, what:"President Easy leading whole ranks" },
  { key:"SHE", game:"shithead", level:"easy", cfg:{}, what:"Shithead Easy as shipped: random half the time, no swap" },
  { key:"SHM", game:"shithead", level:"medium", cfg:{}, what:"Shithead Medium as shipped: random 1 time in 5" },
  { key:"SHM10", game:"shithead", level:"medium", cfg:{ rand:.1 }, what:"Shithead Medium random 1 time in 10" },
  { key:"SHM35", game:"shithead", level:"medium", cfg:{ rand:.35 }, what:"Shithead Medium random 35% of the time" },
  { key:"SHH", game:"shithead", level:"hard", cfg:{}, what:"Shithead Hard as shipped: no 10 burn rule, plays the 7 attack, pile memory to J" },
  { key:"SHH8", game:"shithead", level:"hard", cfg:{ burn:8 }, what:"Shithead Hard burning on a pile of 8 or more" },
  { key:"SHHK", game:"shithead", level:"hard", cfg:{ at:"K" }, what:"Shithead Hard burning only when its lowest is K or higher" },
  { key:"SHE50", game:"shithead", level:"easy", cfg:{ rand:.5 }, what:"Shithead Easy playing at random half the time" },
  { key:"SHES", game:"shithead", level:"easy", cfg:{ swap:true }, what:"Shithead Easy that swaps" },
  { key:"SHHP", game:"shithead", level:"hard", cfg:{ press:"J" }, what:"Shithead Hard pressing the next seat on its up or blind row" },
  { key:"SHHP8", game:"shithead", level:"hard", cfg:{ burn:8, press:"J" }, what:"SHHP burning on a pile of 8 or more" },
  { key:"SHH7", game:"shithead", level:"hard", cfg:{ seven:1 }, what:"Shithead Hard playing a 7 on a next seat whose face-up cards can't follow it" },
  { key:"SHH7K", game:"shithead", level:"hard", cfg:{ seven:2 }, what:"SHH7 keeping 7s back while another ordinary rank goes" },
  { key:"CBE", game:"cribbage", level:"easy", cfg:{}, what:"Cribbage Easy as shipped: 10% random, no crib samples, undercounts 10%" },
  { key:"CBEU20", game:"cribbage", level:"easy", cfg:{ under:.2 }, what:"Cribbage Easy undercounting 20%" },
  { key:"CBEU10", game:"cribbage", level:"easy", cfg:{ under:.1 }, what:"Cribbage Easy undercounting 10%" },
  { key:"CBEU0", game:"cribbage", level:"easy", cfg:{ under:0 }, what:"Cribbage Easy that never undercounts" },
  { key:"CBM", game:"cribbage", level:"medium", cfg:{}, what:"Cribbage Medium as shipped: 24 crib samples" },
  { key:"CBH", game:"cribbage", level:"hard", cfg:{}, what:"Cribbage Hard as shipped: 120 crib samples, pegging by search over 80 hands" },
  { key:"CBHL0", game:"cribbage", level:"hard", cfg:{ look:0 }, what:"Cribbage Hard pegging by the old penalties, flush defence 5" },
  { key:"CBHL160", game:"cribbage", level:"hard", cfg:{ look:160 }, what:"Cribbage Hard pegging by search, 160 sampled hands" },
  { key:"CBH400", game:"cribbage", level:"hard", cfg:{ crib:400 }, what:"Cribbage Hard at 400 crib samples" },
  { key:"CBM0", game:"cribbage", level:"medium", cfg:{ crib:0 }, what:"Cribbage Medium ignoring the cribs" },
  { key:"CBE20", game:"cribbage", level:"easy", cfg:{ wild:.2 }, what:"Cribbage Easy 20% random" },
  { key:"CBE10", game:"cribbage", level:"easy", cfg:{ wild:.1 }, what:"Cribbage Easy 10% random" },
  { key:"CBMS", game:"cribbage", level:"medium", cfg:{ smart:true }, what:"Cribbage Medium with Hard's pegging" },
  { key:"CBHF", game:"cribbage", level:"hard", cfg:{ flush:10 }, what:"Cribbage Hard defending pegging flushes at full expected points" },
  { key:"CBHF5", game:"cribbage", level:"hard", cfg:{ flush:5 }, what:"Cribbage Hard defending pegging flushes at half weight" },
  { key:"CBHL", game:"cribbage", level:"hard", cfg:{ look:40 }, what:"Cribbage Hard pegging by search, 40 sampled hands" },
  { key:"CBHL80", game:"cribbage", level:"hard", cfg:{ look:80 }, what:"Cribbage Hard pegging by search, 80 sampled hands" },
  { key:"CBE5", game:"cribbage", level:"easy", cfg:{ wild:.05 }, what:"Cribbage Easy 5% random" },
  { key:"CBE10C", game:"cribbage", level:"easy", cfg:{ crib:24 }, what:"Cribbage Easy weighing the cribs (24 samples)" },
  { key:"LOE", game:"lastorders", level:"easy", cfg:{}, what:"Last Orders Easy as shipped: width 300, noise 0.6" },
  { key:"LOE6", game:"lastorders", level:"easy", cfg:{ noise:.6 }, what:"Last Orders Easy with 0.6 noise" },
  { key:"LOER0", game:"lastorders", level:"easy", cfg:{ rand:0 }, what:"Last Orders Easy with no random moves" },
  { key:"LOER30", game:"lastorders", level:"easy", cfg:{ rand:.3 }, what:"Last Orders Easy 30% random" },
  { key:"LOM300", game:"lastorders", level:"medium", cfg:{ scale:300 }, what:"Last Orders Medium, logistic width 300" },
  { key:"LOHZ05", game:"lastorders", level:"hard", cfg:{ noise:.05 }, what:"Last Orders Hard with 0.05 noise" },
  { key:"LOHZ15", game:"lastorders", level:"hard", cfg:{ noise:.15 }, what:"Last Orders Hard with 0.15 noise" },
  { key:"LOM", game:"lastorders", level:"medium", cfg:{}, what:"Last Orders Medium as shipped: width 300, no noise" },
  { key:"LOM90", game:"lastorders", level:"medium", cfg:{ scale:90 }, what:"Last Orders Medium, logistic width 90" },
  { key:"LOE90", game:"lastorders", level:"easy", cfg:{ scale:90 }, what:"Last Orders Easy, logistic width 90" },
  { key:"LOH", game:"lastorders", level:"hard", cfg:{}, what:"Last Orders Hard as shipped: width 300, noise 0.15" },
  { key:"LOHZ30", game:"lastorders", level:"hard", cfg:{ noise:.3 }, what:"Last Orders Hard with 0.3 noise" },
  { key:"LOHZ60", game:"lastorders", level:"hard", cfg:{ noise:.6 }, what:"Last Orders Hard with 0.6 noise" },
  { key:"LOHS20", game:"lastorders", level:"hard", cfg:{ scale:20 }, what:"Last Orders Hard, logistic width 20" },
  { key:"LOHS45", game:"lastorders", level:"hard", cfg:{ scale:45 }, what:"Last Orders Hard, logistic width 45" },
  { key:"LOHN0", game:"lastorders", level:"hard", cfg:{ nb:0 }, what:"Last Orders Hard ignoring claimed neighbours" },
  { key:"LOHN1", game:"lastorders", level:"hard", cfg:{ nb:1 }, what:"Last Orders Hard, a claimed neighbour weighs 1" },
  { key:"LOE15", game:"lastorders", level:"easy", cfg:{ rand:.15 }, what:"Last Orders Easy 15% random" },
  { key:"LOE0", game:"lastorders", level:"easy", cfg:{ rand:0 }, what:"Last Orders Easy, noise only" },
  { key:"LOHR", game:"lastorders", level:"hard", cfg:{ reply:4 }, what:"Last Orders Hard, top 4 moves net of the best reply, 6 hands" },
  { key:"LOHR8", game:"lastorders", level:"hard", cfg:{ reply:6, rs:10 }, what:"Last Orders Hard, top 6 moves net of the best reply, 10 hands" },
  { key:"LOHS60", game:"lastorders", level:"hard", cfg:{ scale:60 }, what:"Last Orders Hard, logistic width 60" },
  { key:"LOHS90", game:"lastorders", level:"hard", cfg:{ scale:90 }, what:"Last Orders Hard, logistic width 90" },
  { key:"LOHS150", game:"lastorders", level:"hard", cfg:{ scale:150 }, what:"Last Orders Hard, logistic width 150" },
  { key:"LOHS300", game:"lastorders", level:"hard", cfg:{ scale:300 }, what:"Last Orders Hard, logistic width 300" },
  { key:"LOHS1K", game:"lastorders", level:"hard", cfg:{ scale:1000 }, what:"Last Orders Hard, logistic width 1000" },
  { key:"BMHC", game:"blackmaria", level:"hard", cfg:{ same:true }, what:"Black Maria Hard, every option's rollouts on a sample share one random stream" },
  { key:"BMHC60", game:"blackmaria", level:"hard", cfg:{ same:true, play:60, pass:60 }, what:"BMHC at half the samples" },
  { key:"PDHMC", game:"president", level:"hard", cfg:{ mc:60, ms:400 }, what:"President Hard by Monte Carlo: 60 deals, Hard's rules in the rollouts, 400ms budget" },
  { key:"PDHMC30", game:"president", level:"hard", cfg:{ mc:30, ms:200 }, what:"President Hard by Monte Carlo: 30 deals, 200ms budget" },
  { key:"SHHM", game:"shithead", level:"hard", cfg:{ mem:"A" }, what:"Shithead Hard with pile memory: blocks a fully known next seat with any rank" },
  { key:"SHHMJ", game:"shithead", level:"hard", cfg:{ mem:"J" }, what:"Shithead Hard with pile memory: blocks with J or lower only" },
  { key:"CBHP5", game:"cribbage", level:"hard", cfg:{ pv:.5 }, what:"Cribbage Hard throwing for pegging at half weight" },
  { key:"CBHP1", game:"cribbage", level:"hard", cfg:{ pv:1 }, what:"Cribbage Hard throwing for pegging at full weight" },
  { key:"CBHE", game:"cribbage", level:"hard", cfg:{ end:1 }, what:"Cribbage Hard pegging out to win, and blocking the other side's peg-out" },
  { key:"CBHPE", game:"cribbage", level:"hard", cfg:{ pv:.5, end:1 }, what:"CBHP5 with the peg-out play" },
  { key:"LOHT1", game:"lastorders", level:"hard", cfg:{ noise:0, tie:1, eps:.05 }, what:"Last Orders Hard, no noise: the lowest card among moves within 0.05" },
  { key:"LOHT2", game:"lastorders", level:"hard", cfg:{ noise:0, tie:2, eps:.05 }, what:"Last Orders Hard, no noise: its fullest marker among moves within 0.05" },
  { key:"LOHT1W", game:"lastorders", level:"hard", cfg:{ noise:0, tie:1, eps:.15 }, what:"Last Orders Hard, no noise: the lowest card among moves within 0.15" },
  { key:"LOHH", game:"lastorders", level:"hard", cfg:{ hold:.02 }, what:"Last Orders Hard holding back formation cards, 0.02 a card" },
  { key:"LOHH5", game:"lastorders", level:"hard", cfg:{ hold:.05 }, what:"Last Orders Hard holding back formation cards, 0.05 a card" },
  { key:"PDHNB", game:"president", level:"hard", cfg:{ burn:false }, what:"President Hard without the burn rule" },
  { key:"PDHMC120", game:"president", level:"hard", cfg:{ mc:120, ms:800 }, what:"President Hard by Monte Carlo: 120 deals, 800ms budget" },
  { key:"PDHR", game:"president", level:"hard", cfg:{ mc:0, ms:0 }, what:"President Hard by its rules alone, as shipped until 11 Dec: counts cards, keeps 2s while over 6 cards" },
  { key:"LOHT1S", game:"lastorders", level:"hard", cfg:{ noise:0, tie:1, eps:.01 }, what:"Last Orders Hard, no noise: the lowest card among moves within 0.01" },
  { key:"LOHT1T", game:"lastorders", level:"hard", cfg:{ noise:0, tie:1, eps:.003 }, what:"Last Orders Hard, no noise: the lowest card among moves within 0.003" },
  { key:"LOHZ001", game:"lastorders", level:"hard", cfg:{ noise:.001 }, what:"Last Orders Hard with 0.001 noise: breaks exact ties only" },
  { key:"LOHZ01", game:"lastorders", level:"hard", cfg:{ noise:.01 }, what:"Last Orders Hard with 0.01 noise" },
  { key:"EUE", game:"euchre", level:"easy", cfg:{}, what:"Euchre Easy as shipped: 10 bid / 12 play samples, 25% random" },
  { key:"EUM", game:"euchre", level:"medium", cfg:{}, what:"Euchre Medium as shipped: 30 / 40" },
  { key:"EUH", game:"euchre", level:"hard", cfg:{}, what:"Euchre Hard as shipped: 240 / 360, same deals, 400ms budget" },
  { key:"EUHB", game:"euchre", level:"hard", cfg:{ bar:.4 }, what:"Euchre Hard calling only above +0.4 expected" },
  { key:"EUHB0", game:"euchre", level:"hard", cfg:{ bar:0 }, what:"Euchre Hard calling on any expected gain" },
  { key:"EUHC", game:"euchre", level:"hard", cfg:{ bid:80, play:120, same:1 }, what:"Euchre Hard until 11 Dec (80 / 120) with same deals" },
  { key:"EUHC0", game:"euchre", level:"hard", cfg:{ bid:80, play:120, same:1, bar:0 }, what:"EUHC calling on any expected gain" },
  { key:"EUHS", game:"euchre", level:"hard", cfg:{ bid:240, play:360, same:0 }, what:"Euchre Hard without same deals: 240 / 360" },
  { key:"EUHCS", game:"euchre", level:"hard", cfg:{}, what:"Euchre Hard as shipped from 11 Dec, the same as EUH" },
  { key:"EUH0", game:"euchre", level:"hard", cfg:{ bid:80, play:120, same:0 }, what:"Euchre Hard until 11 Dec: 80 / 120, each call option on its own deals" },
  { key:"EUH6", game:"euchre", level:"hard", cfg:{ bid:480, play:720 }, what:"Euchre Hard with double the samples: 480 / 720" },
  { key:"EUHPB", game:"euchre", level:"hard", cfg:{ bid:80 }, what:"Euchre Hard with the old 80 call samples" },
  { key:"EUHPP", game:"euchre", level:"hard", cfg:{ play:120 }, what:"Euchre Hard with the old 120 play samples" },
  { key:"EUHG4", game:"euchre", level:"hard", cfg:{ sc:4 }, what:"Euchre Hard playing to the score: a hand that ends the game worth 4" },
  { key:"EUHG10", game:"euchre", level:"hard", cfg:{ sc:10 }, what:"Euchre Hard playing to the score: a hand that ends the game worth 10" }
];

// Inside the engine: each game's lab adapter. who: the seat to move or -1; timed/step: an automatic step; score: per seat, higher better,
// with win and last shares.
const LAB_SRC = `
const labShare = (t, f)=>{ const x = f(...t), k = t.filter(y=> y===x).length; return t.map(y=> y===x ? 1/k : 0); };
const labTot = (M, f)=> M.players.map((_, s)=> f * M.rounds.reduce((a, r)=> a + r.pts[s], 0));
const labOut = t=> ({ score:t, win:labShare(t, Math.max), last:labShare(t, Math.min) });
const LAB = {
  blackmaria:{ lv:BM_LV, make:(P, o)=> bmNew(P), timed:M=> false, step:M=>{},
    who:M=> M.status!=="play" ? -1 : M.phase==="pass" ? M.cur.passes.findIndex(p=> !p) : M.turn, move:(M, s)=> bmBotMove(M),
    score:M=> labOut(labTot(M, -1)) },
  president:{ lv:PD_LV, make:(P, o)=> pdNew(P, [3, 5, 10].includes(o.hands) ? o.hands : 5), timed:M=> false, step:M=>{},
    who:M=> M.status!=="play" ? -1 : pdDue(M), move:(M, s)=> pdBotMove(M),
    score:M=> labOut(labTot(M, 1)) },
  shithead:{ lv:SH_LV, make:(P, o)=> shNew(P), timed:M=> false, step:M=>{},
    who:M=> shDue(M), move:(M, s)=> shBotMove(M),
    score:M=> labOut(M.players.map((_, s)=> M.n - 1 - M.out.indexOf(s))) },
  cribbage:{ lv:CB_LV, make:(P, o)=> cbNew(P, o), timed:M=> M.status==="play" && !!M.cur.until && (M.cur.stage!=="counter" || cbBotNext(M) < 0), step:M=> cbAdvance(M),
    who:M=> cbBotNext(M), move:(M, s)=> cbBotMove(M, s),
    score:M=>{ const t = M.players.map((_, s)=> M.score[cbSide(M, s)]), lo = Math.min(...t);
      return { score:t, win:M.players.map((_, s)=> cbSide(M, s)===M.winner ? 1 : 0), last:t.map(x=> x===lo ? 1 : 0) }; } },
  lastorders:{ lv:LO_LV, make:(P, o)=> loNew(P, { expert:!!o.expert, rounds:[1, 3, 5].includes(o.rounds) ? o.rounds : 1 }),
    timed:M=> M.status==="play" && M.winner!=null, step:M=> loNextRound(M),
    who:M=> M.status==="play" && M.winner==null ? M.turn : -1, move:(M, s)=> loBotMove(M),
    score:M=> labOut(M.scores.slice()) },
  euchre:{ lv:EU_LV, make:(P, o)=> euNew(P, o), timed:M=> false, step:M=>{},
    who:M=> M.status!=="play" ? -1 : M.turn, move:(M, s)=> euBotMove(M),
    score:M=>{ const t = M.players.map((_, s)=> M.scores[s % 2] - M.scores[1 - s % 2]); return { score:t, win:t.map(x=> x > 0 ? 1 : 0), last:t.map(x=> x < 0 ? 1 : 0) }; } }
};`;

const engine = html=> `const ol = {}, state = {};\n${[...GM_NAMES, ...CB_NAMES].filter((x, i, a)=> a.indexOf(x)===i).map(x=> grab(html, x)).join("\n")}\n${LAB_SRC}`;

// Math.random draws from rand.fn; crypto (the decks) from deal.fn, so a deal never depends on how the bots played.
function load(src, con, rand, deal){
  const M = Object.create(Math);
  M.random = ()=> rand.fn();
  const cr = { getRandomValues:a=>{ for(let i=0;i<a.length;i++) a[i] = Math.floor(deal.fn() * 4294967296); return a; } };
  return new Function("crypto", "console", "Math", `${src}\nreturn LAB;`)(cr, con, M);
}

const mean = a=> a.reduce((x, y)=> x + y, 0) / a.length;
const sdev = a=>{ const m = mean(a); return Math.sqrt(a.reduce((x, y)=> x + (y - m)**2, 0) / (a.length - 1)); };
// Per variant: ms and moves, the slowest move, engine errors, and its seats (hg), their score (ht), wins (hw) and last places (hl).
const STATS = ["ms", "moves", "slow", "errs", "hg", "ht", "hw", "hl"];

function opts(){
  const o = { game:"", only:"", players:0, o:"", games:2000, threads:Math.max(1, cpus().length - 1), look:250, min:1, crn:1, save:1, out:"", merge:"", minutes:0 };
  const a = process.argv.slice(2), text = ["game", "only", "o", "out", "merge"];
  for(let i=0;i<a.length;i+=2){
    const k = a[i].replace(/^--/, "");
    if(!(k in o) || a[i+1]==null) throw new Error(`Options: --game ${Object.keys(GAMES).join("|")} --only KEYS --players N --o key:value,... --games N --threads N --minutes M --look N --min X --crn 1|0 --save 1|0 --out FILE --merge DIR (keys: ${VARIANTS.map(x=> x.key).join(", ")})`);
    o[k] = text.includes(k) ? a[i+1] : Number(a[i+1]);
  }
  if(!(o.games >= 2) || !(o.threads >= 1) || !(o.look >= 0) || !(o.min >= 0) || !(o.minutes >= 0) || !(o.players >= 0) || ![0, 1].includes(o.crn) || ![0, 1].includes(o.save))
    throw new Error("--games and --threads take positive numbers; --players, --look, --min and --minutes zero or more; --crn and --save 1 or 0.");
  return o;
}

function main(){
  const o = opts();
  if(o.merge) return merge(o);
  const g = GAMES[o.game];
  if(!g) throw new Error(`--game takes one of ${Object.keys(GAMES).join(", ")}`);
  const vs = o.only.split(",").map(k=> VARIANTS.findIndex(x=> x.key===k.trim() && x.game===o.game));
  if(vs.length < 2 || vs.some(i=> i < 0) || new Set(vs).size!==vs.length) throw new Error(`--only takes two or more of ${VARIANTS.filter(x=> x.game===o.game).map(x=> x.key).join(", ")}`);
  o.players ||= g.players;
  if(!(o.players >= g.min && o.players <= g.max)) throw new Error(`${g.name} takes ${g.min} to ${g.max} players`);
  o.oo = Object.fromEntries(o.o.split(",").map(x=> x.trim()).filter(Boolean).map(p=>{ const [k, v = "1"] = p.split(":"); return [k, isNaN(+v) ? v==="true" : +v]; }));
  const src = engine(readPage());
  if(!load(src, console, { fn:Math.random }, { fn:Math.random })[o.game]) throw new Error(`The engine has no lab adapter for ${o.game}`);
  const ups = vs.slice(1).map(a=> ({ a, b:vs[0], stop:null })), per = Math.max(1, Math.round(o.games / 2 / ups.length));
  const sent = ups.map(()=> 0), got = ups.map(()=> []), res = [], t0 = Date.now(), cost = Object.fromEntries(STATS.map(k=> [k, VARIANTS.map(()=> 0)]));
  let done = false, paintAt = 0, busy = 0, stalled = 0, stuck = null;
  const finish = ()=>{
    if(done) return;
    done = true;
    pool.forEach(w=> w.terminate());
    const run = { lab:"game", o, vs, ups, res, cost, ms:Date.now() - t0, planned:ups.length * per, stalled };
    if(o.out) writeFileSync(o.out, JSON.stringify(run));
    const text = report(run);
    console.log("\n" + text);
    if(o.save && res.length) console.log(`\nSaved to ${save(text, o.game + "-mac")}`);
    if(o.save && stuck) console.log(`The first stalled game saved to ${save(JSON.stringify(stuck, null, 1), o.game + "-stall")}`);
    process.exit(0);
  };
  const send = w=>{
    let u = -1;
    if(!(o.minutes && Date.now() - t0 > o.minutes * 60000)) ups.forEach((x, i)=>{ if(!x.stop && sent[i] < per && (u < 0 || sent[i] < sent[u])) u = i; });
    if(u >= 0){ sent[u]++; busy++; w.postMessage([ups[u].a, ups[u].b]); }
    else if(!busy) finish();
  };
  // Early stop: clear when the score edge is beyond 3.29 standard errors at a look, flat when win share's ±95% sits inside ±min points.
  const check = i=>{
    const D = got[i], k = D.length;
    if(!o.look || ups[i].stop || k % o.look) return;
    const s0 = D.map(d=> d[0]), s1 = D.map(d=> d[1] * 100);
    if(Math.abs(mean(s0)) > 3.29 * sdev(s0) / Math.sqrt(k)) ups[i].stop = `clear at ${k*2} games`;
    else if(Math.abs(mean(s1)) + 1.96 * sdev(s1) / Math.sqrt(k) < o.min) ups[i].stop = `flat at ${k*2} games`;
  };
  const pool = Array.from({length:Math.min(o.threads, ups.length * per)}, ()=>{
    const w = new Worker(fileURLToPath(import.meta.url), { workerData:{ src, game:o.game, n:o.players, o:o.oo, crn:!!o.crn } });
    w.on("message", m=>{
      busy--;
      for(const k of STATS) m[k].forEach((x, i)=>{ cost[k][i] = k==="slow" ? Math.max(cost[k][i], x) : cost[k][i] + x; });
      if(m.stalled){ stalled++; stuck ||= m.stuck; }
      else { res.push({ a:m.a, b:m.b, d:m.d }); const i = ups.findIndex(u=> u.a===m.a); got[i].push(m.d); check(i); }
      if(Date.now() - paintAt > 5000){
        paintAt = Date.now();
        const live = ups.filter((u, j)=> !u.stop && sent[j] < per).length;
        process.stdout.write(`\r${res.length*2} games · ${Math.round(res.length * 2 / ((Date.now() - t0) / 60000))} a minute · ${live} of ${ups.length} match-ups still running   `);
      }
      send(w);
    });
    w.on("error", e=>{ console.error("\nA worker failed; stopping with what's done:", e); finish(); });
    return w;
  });
  pool.forEach(send);
  process.on("SIGINT", finish);
}

// One report from a folder of shards (--out files of one setup), as GitHub Actions' merge job runs it.
function merge(o){
  const runs = readdirSync(o.merge).filter(f=> f.endsWith(".json")).map(f=> JSON.parse(readFileSync(join(o.merge, f), "utf8")));
  if(!runs.length) throw new Error(`No shard files (.json) in ${o.merge}`);
  const A = runs[0], same = r=> JSON.stringify([r.vs, r.o.game, r.o.players, r.o.oo, r.o.crn]);
  if(runs.some(r=> same(r)!==same(A))) throw new Error("The shards don't share one setup (game, variants, players, options, shared randoms).");
  const cost = Object.fromEntries(STATS.map(k=> [k, VARIANTS.map((_, i)=> runs.reduce((a, r)=> k==="slow" ? Math.max(a, r.cost[k][i] || 0) : a + (r.cost[k][i] || 0), 0))]));
  const ups = A.ups.map(u=>{ const n = runs.filter(r=> r.ups.find(x=> x.a===u.a).stop).length; return { ...u, stop:n ? `stopped early in ${n} of ${runs.length} shards` : null }; });
  const text = report({ ...A, ups, cost, res:runs.flatMap(r=> r.res), ms:Math.max(...runs.map(r=> r.ms)), planned:runs.reduce((a, r)=> a + r.planned, 0),
    stalled:runs.reduce((a, r)=> a + r.stalled, 0), shards:runs.length });
  console.log(text);
  if(o.save) console.log(`\nSaved to ${save(text, `${A.o.game}-actions${process.env.LAB_PART ? "-" + process.env.LAB_PART : ""}`)}`);
}

function save(text, where){
  const d = new Date(), p = x=> String(x).padStart(2, "0"), dir = new URL("../lab/reports/", import.meta.url), e = process.env;
  const base = `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${where}`;
  let file = new URL(base + ".txt", dir);
  for(let k=2; existsSync(file); k++) file = new URL(`${base}-${k}.txt`, dir);
  const head = e.GITHUB_SHA ? `GitHub Actions run ${e.GITHUB_RUN_NUMBER} · branch ${e.GITHUB_REF_NAME} · commit ${e.GITHUB_SHA.slice(0, 7)}` : `node tools/gamelab.mjs ${process.argv.slice(2).join(" ")}`;
  mkdirSync(dir, { recursive:true });
  writeFileSync(file, `${head}\n\n${text}\n`);
  return fileURLToPath(file);
}

function report({ o, vs, ups, res, cost, ms, planned, shards, stalled }){
  if(!res.length) return "No games finished.";
  const g = GAMES[o.game], ref = vs[0], by = {}, pad = (s, w)=> String(s).padEnd(w), pc = (x, y)=> Math.round(100 * x / Math.max(1, y)) + "%";
  const sg = (x, dp)=> (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(dp), ci = a=> a.length < 2 ? 0 : 1.96 * sdev(a) / Math.sqrt(a.length);
  for(const r of res) (by[r.a] ||= []).push(r.d);
  const opt = Object.entries(o.oo || {}).map(([k, v])=> `${k} ${v}`).join(", "), lines = [];
  lines.push(`Game lab · ${g.name} · ${o.players} players${opt ? ` · ${opt}` : ""}${o.crn ? "" : " · shared randoms off"}${shards ? ` · ${shards} shards` : ""} · ${res.length*2}${res.length < planned ? ` of up to ${planned*2}` : ""} games, ${res.length} same-deals pairs · ${Math.round(ms/60000)} min`);
  lines.push(`Each against ${VARIANTS[ref].key} on the same deals (±95%): ${g.unit} a game, then points of win share. Clear only when a range misses 0.`);
  for(const i of vs){
    const D = by[i] || [], s0 = D.map(d=> d[0]), s1 = D.map(d=> d[1] * 100), u = ups.find(x=> x.a===i), per = cost.ms[i] / Math.max(1, cost.moves[i]);
    const score = i===ref ? pad("reference", 47) : `${pad(`${sg(D.length ? mean(s0) : 0, g.dp)} ±${ci(s0).toFixed(g.dp)} ${g.unit}`, 30)} ${pad(`${sg(D.length ? mean(s1) : 0, 1)} ±${ci(s1).toFixed(1)} win`, 16)}`;
    lines.push(`  ${pad(VARIANTS[i].key, 7)} ${score} ${pad(`${per.toFixed(1)} ms a move, slowest ${cost.slow[i].toFixed(0)}`, 30)} ${u && u.stop ? u.stop + " · " : ""}${cost.errs[i] ? cost.errs[i] + " engine errors · " : ""}${VARIANTS[i].what}`);
  }
  lines.push("", "Each variant's own seats, a game (raw: read against the reference in the same run):");
  for(const i of vs) if(cost.hg[i]) lines.push(`  ${pad(VARIANTS[i].key, 7)} ${g.raw} ${pad((g.sign * cost.ht[i] / cost.hg[i]).toFixed(g.dp), 7)} won ${pad(pc(cost.hw[i], cost.hg[i]), 5)} last ${pc(cost.hl[i], cost.hg[i])}`);
  if(stalled) lines.push("", `${stalled} pairs went past 20,000 moves and were dropped as stalled: a bug.`);
  if(ups.some(u=> u.stop)) lines.push("", `Early stops: clear is beyond 3.29 standard errors of ${g.unit} at a look, flat is win share's whole range inside ±${o.min} points.`);
  lines.push("", "Engine errors are moves where a bot threw and played safe: any at all is a bug. Slowest is the worst single move on this machine; cw-games caps a bot move at 2000ms.");
  return lines.join("\n");
}

// A job: one seating and one set of deals, played twice with the two variants on alternate seats (partners at 4-player Cribbage), then
// swapped. With crn each seat's bot draws from its own seeded stream, replayed for the swap.
function worker(){
  const { src, game, n, o, crn } = workerData, errs = VARIANTS.map(()=> 0), rand = { fn:Math.random }, deal = { fn:Math.random };
  let cur = 0;
  const quiet = { warn:()=>{ errs[cur]++; }, error:()=>{ errs[cur]++; }, log:()=>{} };
  const G = load(src, quiet, rand, deal)[game];
  const cfgs = VARIANTS.map(x=> G.lv && G.lv[x.level] ? { ...G.lv[x.level], ...x.cfg } : null);
  parentPort.on("message", ([a, b])=>{
    const S = Object.fromEntries(STATS.map(k=> [k, VARIANTS.map(()=> 0)])), d = [0, 0], ds = seed(), dm = seed(), sd = Array.from({length:n}, seed);
    errs.fill(0);
    let stalled = 0, stuck = null;
    for(const flip of [false, true]){
      const seat = Array.from({length:n}, (_, i)=> (i % 2===0)!==flip ? a : b), gens = sd.map(x=> seeded(...x)), mk = seeded(...dm);
      deal.fn = seeded(...ds); rand.fn = mk;
      const M = G.make(seat.map((x, i)=> ({ name:"Seat " + i, drink:null, bot:{ level:VARIANTS[x].level, persona:"gambler" } })), o);
      for(let k=0; M.status==="play"; k++){
        if(k > 20000){
          stalled = 1;
          stuck = { seats:seat.map(x=> VARIANTS[x].key), tail:(M.log || []).slice(-60), at:Object.fromEntries(Object.entries(M).filter(([x])=> !["log", "dealt", "hist", "rounds", "players", "timer", "moving", "kicked"].includes(x))) };
          break;
        }
        if(G.timed(M)){ rand.fn = mk; G.step(M); continue; }
        const s = G.who(M);
        if(s < 0) throw new Error(`${game}: nobody to move`);
        cur = seat[s];
        if(cfgs[cur]) G.lv[VARIANTS[cur].level] = cfgs[cur];
        rand.fn = crn ? gens[s] : Math.random;
        const t = performance.now();
        G.move(M, s);
        const dt = performance.now() - t;
        S.ms[cur] += dt; S.moves[cur]++; S.slow[cur] = Math.max(S.slow[cur], dt);
      }
      if(stalled) break;
      const { score, win, last } = G.score(M);
      const side = f=>{ const s = [0, 0], c = [0, 0]; seat.forEach((x, i)=>{ const j = x===a ? 0 : 1; s[j] += f(i); c[j]++; }); return s[0]/c[0] - s[1]/c[1]; };
      d[0] += side(i=> score[i]) / 2; d[1] += side(i=> win[i]) / 2;
      seat.forEach((x, i)=>{ S.hg[x]++; S.ht[x] += score[i]; S.hw[x] += win[i]; S.hl[x] += last[i]; });
    }
    parentPort.postMessage({ a, b, d, stalled, stuck, ...S, errs:errs.slice() });
  });
}

if(isMainThread) main(); else worker();
