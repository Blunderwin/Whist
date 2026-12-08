// Daily puzzles (HANDOFF §25 Daily Puzzles): finds one-hand decisions worth a puzzle, grades every answer by playing it out with the
// page's own bots, and writes the list into index.html between the PZ:BEGIN and PZ:END lines.
// node tools/puzzlegen.mjs --days 30   fills the next 30 days from today that have no puzzle, saving after each one; --redo 1 first
// drops every puzzle after today. Every run first copies the explanations in tools/pznotes.json into the puzzles they were written for;
// --days 0 only does that.
// Options: --days N, --k N (likely deals that pick a puzzle), --pub N (fresh likely deals that check it and give its published numbers),
// --level hard|medium|easy (the bots that play the answers out), --gap N (tenths of a point the best answer must beat the rest by),
// --tries N (deals tried a day), --fit N (deals drawn for each one kept, weighed by the bids), --redo 1, --workers N.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { webcrypto } from "node:crypto";
import { fileURLToPath } from "node:url";
import { readPage, engineSource, grab, seeded, seed } from "./labengine.mjs";

const PAGE = fileURLToPath(new URL("../index.html", import.meta.url));
const NOTES = fileURLToPath(new URL("./pznotes.json", import.meta.url));
const O = { days:14, k:48, pub:192, level:"hard", gap:10, tries:400, fit:8, redo:0, workers:Math.max(1, availableParallelism() - 1) };
const SUITS = "SHDC", RANKS = "23456789TJQKA";

// Scripted puzzles: your hand and the bids are fixed, the other hands dealt at random. Each goes into the first free day once (sid), held to
// the same test as the rest; one with nothing clear in 3 deals gives its day to a generated puzzle and waits for the next run.
// t "bid": b holds the bids before yours (null for seats still to bid). t "trumps": b holds every bid, and you (s) must be the top bidder.
const SCRIPTS = [
  { sid:"nt79", t:"trumps", n:4, c:9, d:3, s:0, h:"ASKSQSJS4HADKDQD6C", b:[7, 1, 0, 0], q:"Seven of nine, and you lead. Which trumps get you exactly there?" }
];

let E, NAMES, R = Math.random, errs = 0;
const rand = { fn:Math.random };

function parse(a){
  for(let i=0;i<a.length;i+=2){
    const k = a[i].replace(/^--/, "");
    if(!(k in O) || a[i+1]==null) throw new Error("Options: --days N --k N --pub N --level hard|medium|easy --gap N --tries N --fit N --redo 1 --workers N");
    O[k] = k==="level" ? a[i+1] : Number(a[i+1]);
  }
  if(!["hard", "medium", "easy"].includes(O.level)) throw new Error("--level is hard, medium or easy");
}

function londonDay(t){ return new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/London", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date(t - 6*3600e3)); }
const nextDay = d=> new Date(Date.parse(d + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);

function readList(html){
  const m = html.match(/\/\/ PZ:BEGIN[^\n]*\nconst PZ = (\[[\s\S]*?\]);\n\/\/ PZ:END/);
  if(!m) throw new Error("index.html has no PZ:BEGIN / PZ:END block");
  return JSON.parse(m[1]);
}
function writeList(list){
  const html = readFileSync(PAGE, "utf8"), body = list.length ? `[\n${list.map(p=> JSON.stringify(p)).join(",\n")}\n]` : "[]";
  writeFileSync(PAGE, html.replace(/(\/\/ PZ:BEGIN[^\n]*\nconst PZ = )\[[\s\S]*?\](;\n\/\/ PZ:END)/, (_, a, b)=> a + body + b));
}
// Older puzzles carried the real deal (x, and its made % as o's fourth value). The real hands are luck, never shown: dropped.
const clean = p=>{ if(!p.x) return p; const { x, ...q } = p; return { ...q, o:q.o.map(a=> a.slice(0, 3)) }; };
// Explanations (§25): pznotes.json maps a day to { h, e }; e goes into that day's puzzle only while its hand is still h.
function notes(list){
  if(!existsSync(NOTES)) return list;
  const N = JSON.parse(readFileSync(NOTES, "utf8"));
  return list.map(p=>{
    const m = N[p.day];
    if(!m) return p;
    if(m.h!==p.h){ console.log(`${p.day}: its note was written for another puzzle; left out.`); return p; }
    return { ...p, e:m.e };
  });
}

// Types rotate by day. The table is drawn fresh: 3 to 7 players, 2 cards up to the most that table deals, 4 at least for a play puzzle.
function specFor(day){
  const t = ["bid", "trumps", "play"][Math.round(Date.parse(day + "T12:00:00Z") / 864e5) % 3], n = 3 + Math.floor(R()*5);
  const lo = t==="play" ? 4 : 2, hi = Math.min(10, Math.floor(52 / n));
  return { t, n, c:lo + Math.floor(R()*(hi - lo + 1)) };
}

async function main(){
  parse(process.argv.slice(2));
  let list = notes(readList(readPage()).map(clean));
  if(O.redo){ const today = londonDay(Date.now()); list = list.filter(p=> p.day <= today); }
  const have = new Set(list.map(p=> p.day)), used = new Set(list.map(p=> p.sid).filter(Boolean)), days = [];
  for(let d = londonDay(Date.now()); days.length < O.days; d = nextDay(d)) if(!have.has(d)) days.push(d);
  const scripts = SCRIPTS.filter(x=> !used.has(x.sid));
  const jobs = days.map((day, i)=> ({ day, spec:i < scripts.length ? { t:scripts[i].t, script:scripts[i] } : specFor(day) }));
  writeList(list);
  if(!jobs.length){ console.log("Notes copied; no days to fill."); return; }
  console.log(`${jobs.length} days from ${days[0]}, ${O.workers} workers, ${O.k} deals to pick and ${O.pub} to publish, at ${O.level}.`);
  let next = 0, done = 0;
  const failed = [], pool = Array.from({length:Math.min(O.workers, jobs.length)}, ()=> new Worker(new URL(import.meta.url), { workerData:{ o:O } }));
  await Promise.all(pool.map(w=> new Promise((res, rej)=>{
    const feed = ()=>{ if(next >= jobs.length){ w.terminate(); res(); return; } w.postMessage(jobs[next++]); };
    w.on("message", ({ day, p, tries, ms, errors })=>{
      done++;
      if(p){ list = [...list.filter(x=> x.day!==day), { day, ...p }].sort((a, b)=> a.day < b.day ? -1 : a.day > b.day ? 1 : 0); writeList(list); }
      else failed.push(day);
      console.log(`${day}: ${p ? `${p.t}, ${p.n} players, ${p.c} cards${p.sid ? `, script ${p.sid}` : ""}` : "nothing found"} after ${tries} deals, ${Math.round(ms/1000)} s${errors ? `, ${errors} engine errors` : ""} (${done} of ${jobs.length})`);
      feed();
    });
    w.on("error", rej);
    feed();
  })));
  console.log(failed.length ? `No puzzle for ${failed.join(", ")}: run it again to fill them.` : "Done.");
}

function worker(){
  Object.assign(O, workerData.o);
  const html = readPage(), quiet = { warn:()=>{ errs++; }, error:()=>{ errs++; }, log(){} }, M = Object.create(Math);
  M.random = ()=> rand.fn();
  E = new Function("crypto", "console", "Math", `${engineSource(html)}\nreturn { BOT_PERSONAS, prNew, prDeck, prBotMove, prBid, prTrumps, prPlay, prBan, prKnow, botBid, botTrumps, botPlay, bcStr, bcInt, bCfg, bWeight };`)(webcrypto, quiet, M);
  NAMES = new Function(`${grab(html, "BOT_NAMES")}\nreturn BOT_NAMES;`)();
  parentPort.on("message", job=>{
    const t = Date.now(), e0 = errs, r = find(job);
    parentPort.postMessage({ day:job.day, p:r ? r.p : null, tries:r ? r.tries : O.tries, ms:Date.now() - t, errors:errs - e0 });
  });
}

function find(job){
  R = seeded(...seed());
  let spec = job.spec, tries = 0;
  if(spec.script){
    for(let i=0;i<3;i++){ const p = attempt(spec); tries++; if(p) return { p, tries }; }
    spec = specFor(job.day);
  }
  for(let i=1;i<=O.tries;i++){
    if(i % 50===0) spec = specFor(job.day);
    const p = attempt(spec); tries++;
    if(p) return { p, tries };
  }
  return null;
}

const rnd = m=> Math.floor(R()*m);
function bShuf(a){ for(let i=a.length-1;i>0;i--){ const j = Math.floor(R()*(i+1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const prof = ()=> E.BOT_PERSONAS.find(p=> p.key==="professor");
const relevel = (P, lv)=> ({ ...P, players:P.players.map(p=> ({ ...p, bot:{ ...p.bot, level:lv } })) });
const cardOrder = (a, b)=> SUITS.indexOf(a[1]) - SUITS.indexOf(b[1]) || RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]);
function legal(hand, trick){
  if(!trick.length) return hand.slice();
  const f = hand.filter(c=> c[1]===trick[0].c[1]);
  return f.length ? f : hand.slice();
}

// The deck for a deal: random, or for a script one that deals the script's hand to its seat.
function deckFor(sc, n, cards, dealer){
  if(!sc) return E.prDeck();
  const mine = sc.h.match(/../g);
  if(mine.length!==cards || new Set(mine).size!==cards) throw new Error(`Script ${sc.sid}: its hand isn't ${cards} different cards`);
  const rest = bShuf(E.prDeck().filter(c=> !mine.includes(c))), hands = Array.from({length:n}, (_, s)=> s===sc.s ? mine.slice() : rest.splice(0, cards)), d = [];
  for(let i=0;i<cards*n;i++) d.push(hands[(dealer+1+i) % n].shift());
  return d.concat(rest);
}

// The unseen cards dealt to the other seats to fit their counts and the voids they've shown; voids dropped after 200 failed tries.
function sample(P, you){
  const c = P.cur, seen = new Set(c.hands[you]), voids = Array(P.n).fill(0);
  for(const tk of [...c.plays.map(x=> x.cards), P.trick]){
    if(!tk.length) continue;
    const L = tk[0].c[1];
    for(const e of tk){ seen.add(e.c); if(e.c[1]!==L) voids[e.s] |= 1 << SUITS.indexOf(L); }
  }
  const pool = [];
  for(const s of SUITS) for(const r of RANKS) if(!seen.has(r + s)) pool.push(r + s);
  for(let tries=0; ; tries++){
    const v = tries < 200 ? voids : voids.map(()=> 0), need = c.hands.map((h, s)=> s===you ? 0 : h.length), out = c.hands.map((_, s)=> s===you ? null : []);
    let spare = pool.length - need.reduce((a, b)=> a + b, 0), ok = true;
    for(const x of bShuf(pool.slice())){
      const bit = 1 << SUITS.indexOf(x[1]), can = need.flatMap((m, s)=> m > 0 && !(v[s] & bit) ? [s] : []);
      let r = R() * (can.reduce((a, s)=> a + need[s], 0) + spare), to = -1;
      for(const s of can) if((r -= need[s]) < 0){ to = s; break; }
      if(to < 0){ if(spare > 0){ spare--; continue; } ok = false; break; }
      out[to].push(x); need[to]--;
    }
    if(ok) return out;
  }
}

// The k deals answers are graded on: fit times as many drawn by sample, then k kept in proportion to how well each fits what every seat has
// bid and played (the bots' own bWeight), so a seat that bid 6 holds a hand worth 6.
function fit(P, you, k){
  const K = E.prKnow(P, you), read = E.bCfg(K).read, pool = Array.from({length:k*O.fit}, ()=> sample(P, you));
  const w = pool.map(h=> E.bWeight(K, h.map(x=> x ? x.map(E.bcInt) : []), read)), tot = w.reduce((a, b)=> a + b, 0), out = [];
  for(let j=0, i=0, acc=w[0], u=R(); j<k; j++){
    const x = (j + u) / k * tot;
    while(acc < x && i < pool.length - 1) acc += w[++i];
    out.push(pool[i]);
  }
  return out;
}

// One answer played to the end of the hand on one deal (hands null: the real one), every later move the bots'. Scored as the page does.
function play(P, hands, you, t, o, sd){
  const Q = structuredClone(P);
  if(hands) hands.forEach((h, s)=>{ if(h) Q.cur.hands[s] = h.slice(); });
  rand.fn = seeded(...sd);
  if(t==="bid") E.prBid(Q, you, o); else if(t==="trumps") E.prTrumps(Q, you, o); else E.prPlay(Q, you, o);
  while(Q.status==="play" && Q.roundIdx===0) E.prBotMove(Q);
  const r = Q.rounds[0], st = Q.settings, k = r.tricks[you], ok = r.bids[you]===k;
  return [ok ? 1 : 0, ok ? st.bonus + (st.addTricks ? k : 0) : st.failTricks ? k : 0, k > r.bids[you] ? 1 : 0];
}
function grade(P, you, t, opts, deals, seeds){
  return opts.map(o=>{
    let made = 0, pts = 0, over = 0;
    deals.forEach((h, i)=>{ const r = play(P, h, you, t, o, seeds[i]); made += r[0]; pts += r[1]; over += r[2]; });
    return [o, Math.round(100 * made / deals.length), Math.round(10 * pts / deals.length), Math.round(100 * over / deals.length)];
  });
}
// Worth a puzzle: one or two answers on top (equal cards tie), clear of every other by gap, and Medium's own answer not among them.
function keep(g, mid, gap){
  const top = Math.max(...g.map(x=> x[2])), tied = g.filter(x=> x[2] >= top - 2), rest = g.filter(x=> x[2] < top - 2);
  return tied.length <= 2 && rest.length > 0 && top - Math.max(...rest.map(x=> x[2])) >= gap && !tied.some(x=> String(x[0])===String(mid));
}

function attempt(spec){
  const sc = spec.script, t = spec.t;
  const n = sc ? sc.n : spec.n, cards = sc ? sc.c : spec.c, dealer = sc ? sc.d : rnd(n);
  let you = sc ? sc.s : t==="trumps" ? null : rnd(n);
  const trick = t==="play" ? 1 + rnd(cards - 3) : -1;
  const players = Array.from({length:n}, (_, s)=> ({ name:"Seat " + s, bot:{ persona:s===you ? prof() : E.BOT_PERSONAS[rnd(E.BOT_PERSONAS.length)], level:O.level } }));
  rand.fn = seeded(...seed());
  const P = E.prNew(players, cards, { dealer, decks:[deckFor(sc, n, cards, dealer), E.prDeck()] });
  const at = ()=> t==="bid" ? P.phase==="bid" && P.turn===you : t==="trumps" ? P.phase==="trumps" : P.phase==="play" && P.turn===you && P.trickNo===trick;
  while(P.status==="play" && P.roundIdx===0 && !at()){
    if(sc && P.phase==="bid") E.prBid(P, P.turn, sc.b[P.turn]);
    else E.prBotMove(P);
  }
  if(P.status!=="play" || P.roundIdx!==0) return null;
  const c = P.cur;
  if(t==="trumps"){
    if(sc && P.turn!==sc.s) throw new Error(`Script ${sc.sid}: seat ${sc.s} isn't the highest bidder`);
    you = P.turn; P.players[you].bot.persona = prof();
    if(!sc && c.bids[you] < 2) return null;
  }
  const ban = t==="bid" ? E.prBan(P) : null;
  const opts = t==="bid" ? Array.from({length:cards+1}, (_, b)=> b).filter(b=> b!==ban) : t==="trumps" ? ["S", "H", "D", "C", "N"] : legal(c.hands[you], P.trick).sort(cardOrder);
  if(t==="play"){ const need = c.bids[you] - c.tricks[you]; if(opts.length < 3 || need < 0 || need > c.hands[you].length) return null; }
  const pick = lv=>{ const k = E.prKnow(lv ? relevel(P, lv) : P, you); return t==="bid" ? E.botBid(k) : t==="trumps" ? E.botTrumps(k) : E.bcStr(E.botPlay(k)); };
  const mid = sc ? null : pick("medium"), hard = pick(null);
  const deals = fit(P, you, O.k), seeds = deals.map(()=> seed());
  if(!keep(grade(relevel(P, "medium"), you, t, opts, deals.slice(0, 16), seeds), mid, O.gap * 0.6)) return null;
  if(!keep(grade(P, you, t, opts, deals, seeds), mid, O.gap)) return null;
  const fresh = fit(P, you, O.pub), g = grade(P, you, t, opts, fresh, fresh.map(()=> seed()));
  if(!keep(g, mid, O.gap)) return null;
  const nm = bShuf(NAMES.slice()).slice(0, n);
  nm[you] = "You";
  const p = { t, n, c:cards, d:c.dealerIndex, s:you, nm, h:c.dealt[you].join(""), b:c.bids.slice(), tr:t==="play" ? c.trumps : null, ld:c.lead,
    pl:[...c.plays.flatMap(x=> x.cards), ...P.trick].map(e=> e.c).join(""), o:g, hb:hard, mb:mid, k:O.pub, lv:O.level };
  if(sc){ p.sid = sc.sid; if(sc.q) p.q = sc.q; }
  return p;
}

if(isMainThread) main().catch(e=>{ console.error(e.message); process.exit(1); });
else worker();
