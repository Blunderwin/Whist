#!/usr/bin/env node
// Opus at the Daily deal (HANDOFF §35): a stdio MCP server that seats Opus at a Whist table as an ordinary player.
// It holds only the page's public anon key and its own seat token, so it sees exactly what a phone sees.
// node opus/whist-mcp.mjs --done exits 0 once this run's game is over (the workflow's retry check).
// node opus/whist-mcp.mjs --played exits 0 when Opus is already on today's Daily deal board (the backup run's skip).
// node opus/whist-mcp.mjs --replays exits 0 while a past Daily deal is left for Opus to replay (the replay jobs' skip).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const NAME = process.env.OPUS_NAME || "Opus";
const MODE = ["practice", "replay"].includes(process.env.OPUS_MODE) ? process.env.OPUS_MODE : "daily";
const EFFORT = process.env.OPUS_EFFORT || "medium";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOTES = process.env.OPUS_NOTES || join(ROOT, "notes");
const SEAT = process.env.OPUS_SEAT || join(tmpdir(), "opus-seat.json");

const readOr = (f, d)=>{ try{ return readFileSync(f, "utf8"); }catch{ return d; } };
const loadSeat = ()=>{ try{ return JSON.parse(readFileSync(SEAT, "utf8")); }catch{ return null; } };
const saveSeat = s=> writeFileSync(SEAT, JSON.stringify(s));

if(process.argv.includes("--done")){ const s = loadSeat(); process.exit(s && s.mode===MODE && s.done ? 0 : 1); }

const SRC = readFileSync(join(ROOT, "index.html"), "utf8");
const BASE = (SRC.match(/url:\s*"(https:\/\/[a-z0-9]+\.supabase\.co)"/) || [])[1];
const ANON = (SRC.match(/anonKey:\s*"([^"]+)"/) || [])[1];
if(!BASE || !ANON){ process.stderr.write("CONFIG.supabase not found in index.html\n"); process.exit(1); }

const DEVICE = "opus-actions", DRINK = "stout";
const BOT_NAMES = ["Wilfred","Mavis","Percy","Hilda","Glenys","Bernard","Doreen","Ianto","Sybil","Reggie","Tamsin","Fergus"];
const BOT_DRINKS = ["lagerpint","ale","ipa","amber","cider","limesoda"];
const SUIT = { S:"Spades", H:"Hearts", D:"Diamonds", C:"Clubs", N:"No trumps" };
const RANKS = "23456789TJQKA";
const PB_LINES = 40, PB_CHARS = 4000;
const H = { apikey:ANON, Authorization:`Bearer ${ANON}`, "Content-Type":"application/json" };

const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const lc = s=> String(s || "").toLowerCase();
const clean = s=> String(s || "").replace(/[^\p{L}\p{N} '.-]/gu, "").slice(0, 24) || "?";
const ord = n=> n==null ? "-" : n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th","st","nd","rd"][n % 10] || "th");
const shift = (day, n)=> new Date(Date.parse(day + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const rank = c=> RANKS.indexOf(c[0]);
const bySuit = (a, b)=> "SHDC".indexOf(a[1]) - "SHDC".indexOf(b[1]) || rank(b) - rank(a);

async function post(path, body){
  for(let n = 0; ; n++){
    let res;
    try{ res = await fetch(BASE + path, { method:"POST", headers:H, body:JSON.stringify(body || {}), signal:AbortSignal.timeout(20000) }); }
    catch(e){ if(n >= 3) throw new Error(`Can't reach the server: ${e.message}`); await sleep(1500 * (n + 1)); continue; }
    const j = await res.json().catch(()=> null);
    if(!res.ok) throw new Error((j && (j.message || j.error)) || `HTTP ${res.status}`);
    return j;
  }
}
const rpc = (fn, args)=> post(`/rest/v1/rpc/${fn}`, args);
const getJ = path=> fetch(BASE + path, { headers:H, signal:AbortSignal.timeout(20000) }).then(r=> r.ok ? r.json() : null).catch(()=> null);
const kick = code=> post("/functions/v1/cw-bot", { code }).catch(()=> null);
if(process.argv.includes("--played")){ const b = await rpc("cw_dd_board", { p_mode:"daily" }); process.exit((b.rows || []).some(r=> lc(r.name)===lc(NAME)) ? 0 : 1); }
if(process.argv.includes("--replays")) process.exit((await replayDays()).length ? 0 : 1);

function score(bid, took, st){
  if(bid==null || took==null) return 0;
  return bid===took ? (st.bonus ?? 10) + (st.addTricks===false ? 0 : took) : (st.failTricks===false ? 0 : took);
}
function totals(v){
  const n = v.players.length, t = Array(n).fill(0), st = v.settings || {};
  (v.rounds || []).forEach(r=>{ for(let s = 0; s < n; s++) t[s] += score(r.bids?.[s], r.tricks?.[s], st); });
  return t;
}
function finalOf(v){
  const t = totals(v), me = t[v.me];
  return { scores:t, score:me, place:1 + t.filter((x, s)=> s!==v.me && x > me).length, status:v.status };
}
function handText(hand, tr, oneLine){
  const order = ["S","H","D","C"].sort((a, b)=> (b===tr) - (a===tr));
  const parts = order.map(s=>{ const cs = hand.filter(c=> c[1]===s).sort(bySuit); return `${SUIT[s]}${s===tr ? " (trumps)" : ""}: ${cs.length ? cs.map(c=> c[0]).join(" ") : "-"}`; });
  return parts.join(oneLine ? " · " : "\n");
}
function legal(v){
  if(v.status!=="play" || v.turn!==v.me || v.me==null) return null;
  if(v.phase==="bid"){
    const n = v.cards, st = v.settings || {};
    let ban = null;
    if(v.me===v.dealer && st.hook && !(st.relaxLast && v.roundIdx===st.startCards - 1)){
      const f = n - (v.bids || []).reduce((a, b, i)=> a + (i===v.dealer || b==null ? 0 : b), 0);
      if(f >= 0 && f <= n) ban = f;
    }
    const out = [];
    for(let b = 0; b <= n; b++) if(b!==ban) out.push(b);
    return { kind:"bid", options:out, ban };
  }
  if(v.phase==="trumps") return { kind:"trumps", options:["S","H","D","C","N"] };
  if(v.phase==="play"){
    const t = v.trick || [], hand = v.hand || [], f = t.length ? hand.filter(c=> c[1]===t[0].c[1]) : [];
    return { kind:"play", options:(f.length ? f : hand).slice().sort(bySuit) };
  }
  return null;
}

let G = null;
const recFile = id=> join(NOTES, "games", `${id}.json`);
const loadRec = (id, code)=>{ const r = JSON.parse(readOr(recFile(id), "null")); return r && r.code===code ? r : { id, mode:MODE, name:NAME, code, effort:EFFORT, hands:{} }; };
function saveRec(){ mkdirSync(join(NOTES, "games"), { recursive:true }); writeFileSync(recFile(G.rec.id), JSON.stringify(G.rec, null, 1)); }
function markDone(){ const s = loadSeat() || { mode:MODE }; if(!s.done) saveSeat({ ...s, done:true }); }

function track(v){
  const R = G.rec;
  R.me = v.me;
  R.players = v.players.map(p=> ({ seat:p.seat, name:clean(p.name), bot:p.bot || null }));
  if(v.status==="play" && v.roundIdx!=null && v.cards!=null){
    const h = R.hands[v.roundIdx] ??= { cards:v.cards, dealer:v.dealer, hand:null, tricks:[] };
    if(!h.hand && v.phase==="bid" && (v.hand || []).length===v.cards) h.hand = v.hand.slice().sort(bySuit);
    h.bids = v.bids;
    if(v.trumps) Object.assign(h, { trumps:v.trumps, trumpsBy:v.trumpsBy });
  }
  const lt = v.lastTrick;
  if(lt && Array.isArray(lt.cards) && lt.cards.length){
    const h = R.hands[lt.r] ??= { cards:null, dealer:null, hand:null, tricks:[] };
    if(!h.tricks.some(t=> t.no===lt.no)) h.tricks.push({ no:lt.no, lead:lt.cards[0].s, win:lt.win, cards:lt.cards.map(e=> ({ s:e.s, c:e.c })) });
  }
  (v.rounds || []).forEach((r, i)=>{
    const h = R.hands[i] ??= { hand:null, tricks:[] };
    Object.assign(h, { cards:r.cards, dealer:r.dealerIndex, bids:r.bids, took:r.tricks, trumps:r.trumps });
  });
  if(v.status!=="play" && v.status!=="lobby") R.final = finalOf(v);
  saveRec();
}
async function view(){
  const v = await rpc("cw_ol_state", { p_code:G.code, p_token:G.token, p_since:null });
  track(v);
  if(v.status!=="play" && v.status!=="lobby") markDone();
  return v;
}
async function wait(){
  const t0 = Date.now(), kicked = {};
  for(;;){
    const v = await view();
    if(v.status!=="play") return v;
    if(v.turn===v.me && ["bid","trumps","play"].includes(v.phase)) return v;
    const p = v.players.find(x=> x.seat===v.turn);
    if(p && p.bot){
      const k = kicked[v.version];
      if(!k || Date.now() - k > 5000){
        if(!k) await sleep(700);
        kicked[v.version] = Date.now();
        await kick(G.code);
        continue;
      }
    }
    if(Date.now() - t0 > 150000) return v;
    await sleep(500);
  }
}

function stateText(v, note){
  const n = v.players.length, st = v.settings || {}, L = [], tot = totals(v);
  const nm = s=> s===v.me ? "You" : clean((v.players.find(p=> p.seat===s) || {}).name || `Seat ${s}`);
  const label = st.daily ? `Daily deal ${st.daily}` : "Practice game";
  if(note) L.push(`Note: ${note}`);
  if(v.status!=="play"){
    const f = finalOf(v);
    L.push(`GAME OVER (${label}, ${v.status}).`);
    L.push(`Final scores: ${[...Array(n).keys()].map(s=> `${nm(s)} ${tot[s]}`).join(", ")}. You came ${ord(f.place)} of ${n} with ${f.score}.`);
    (v.rounds || []).forEach((r, i)=> L.push(`  Hand ${i + 1} (${r.cards} cards, trumps ${SUIT[r.trumps] || "-"}): you bid ${r.bids?.[v.me]}, took ${r.tricks?.[v.me]}, ${score(r.bids?.[v.me], r.tricks?.[v.me], st)} pts`));
    return L.join("\n");
  }
  const order = [...Array(n).keys()].map(k=> (v.dealer + 1 + k) % n);
  L.push(`${label} · hand ${v.roundIdx + 1} of ${st.startCards} · ${v.cards} cards each, ${n * v.cards} dealt and ${52 - n * v.cards} never dealt · dealer: ${nm(v.dealer)}`);
  const pr = (v.rounds || []).at(-1);
  if(pr && v.phase==="bid") L.push(`Last hand: ${order.map(s=> `${nm(s)} bid ${pr.bids?.[s]} took ${pr.tricks?.[s]}`).join(", ")}.`);
  L.push(`Scores so far: ${order.map(s=> `${nm(s)} ${tot[s]}`).join(", ")}`);
  const bids = v.bids || [], sum = bids.reduce((a, b)=> a + (b || 0), 0);
  L.push(`Bids, in bidding order: ${order.map(s=> `${nm(s)} ${bids[s] ?? "-"}`).join(", ")} · total so far ${sum} of ${v.cards}`);
  if(v.trumps) L.push(`Trumps: ${SUIT[v.trumps]}, chosen by ${nm(v.trumpsBy)}`);
  else if(v.phase==="bid"){
    const hi = order.filter(s=> bids[s]!=null).reduce((a, s)=> a==null || bids[s] > bids[a] ? s : a, null);
    L.push(`Trumps: not chosen yet. The highest bidder names them after the bidding (a tie goes to the earlier bid); ${hi==null ? "nobody has bid yet" : `highest so far ${nm(hi)} with ${bids[hi]}`}.`);
  }
  if(v.phase==="play"){
    const tr = v.tricks || [];
    L.push(`Tricks won this hand: ${order.map(s=>{ const w = tr[s] || 0, g = bids[s] - w; return `${nm(s)} ${w} of ${bids[s]} (${g > 0 ? `needs ${g} more` : g===0 ? "made" : `over by ${-g}`})`; }).join(", ")}`);
    const h = G.rec.hands[v.roundIdx], done = (h ? h.tricks : []).slice().sort((a, b)=> a.no - b.no);
    if(done.length < (v.trickNo || 0)) L.push(`(Only ${done.length} of the ${v.trickNo} earlier tricks were seen.)`);
    done.forEach(t=> L.push(`  Trick ${t.no}: ${t.cards.map(e=> `${nm(e.s)} ${e.c}`).join(", ")} -> ${nm(t.win)}`));
    const cur = v.trick || [];
    const seen = [...done.flatMap(t=> t.cards), ...cur].map(e=> e.c), mine = v.hand || [];
    const left = ["S","H","D","C"].map(s=> `${SUIT[s]}${s===v.trumps ? " (trumps)" : ""}: ${[...RANKS].reverse().filter(r=> !seen.includes(r + s) && !mine.includes(r + s)).join(" ") || "none"}`);
    L.push(`Not yet seen and not in your hand (${52 - n * v.cards} cards were never dealt, so some of these are out of play): ${left.join(" · ")}`);
    const voids = [];
    [...done, { cards:cur }].forEach(t=>{ const led = t.cards[0] && t.cards[0].c[1]; t.cards.slice(1).forEach(e=>{ const k = `${nm(e.s)} has no ${SUIT[led]}`; if(e.s!==v.me && e.c[1]!==led && !voids.includes(k)) voids.push(k); }); });
    if(voids.length) L.push(`Known voids: ${voids.join("; ")}.`);
    L.push(cur.length ? `This trick so far: ${cur.map(e=> `${nm(e.s)} ${e.c}`).join(", ")}` : `This trick: ${v.turn===v.me ? "you lead" : `${nm(v.turn)} to lead`}`);
  }
  L.push(`Your hand:\n${handText(v.hand || [], v.trumps)}`);
  const lg = legal(v);
  if(!lg) L.push(`Waiting for ${nm(v.turn)}. Call state to keep waiting.`);
  else if(lg.kind==="bid") L.push(`YOUR BID. Allowed: ${lg.options.join(", ")}${lg.ban!=null ? ` (the hook bars ${lg.ban})` : ""}. Call bid.`);
  else if(lg.kind==="trumps") L.push("YOU WON THE BIDDING: call trumps with S, H, D, C, or N for no trumps.");
  else L.push(`YOUR PLAY. Legal cards: ${lg.options.join(" ")}. Call play.`);
  return L.join("\n");
}

function pickBots(){
  const sh = a=> a.map(x=> [Math.random(), x]).sort((p, q)=> p[0] - q[0]).map(p=> p[1]);
  const ns = sh(BOT_NAMES), ds = sh(BOT_DRINKS);
  return [0, 1, 2].map(i=> ({ name:ns[i], drink:ds[i] }));
}
// The day's shared trio, from the page's own ddSeats (HANDOFF §24 Same table).
function pageSeats(day){
  const cut = (a, z)=>{ const i = SRC.indexOf(a), j = i < 0 ? -1 : SRC.indexOf(z, i); if(j < 0) throw new Error(`${a} not found in index.html`); return SRC.slice(i, j + z.length); };
  const cast = [...SRC.matchAll(/^  \{ who:.*?names:(\[[^\]]*\])/gm)].map(([s, ns])=> ({ names:JSON.parse(ns), lv:(s.match(/ lv:"(\w+)"/) || [])[1], xmas:+(s.match(/ xmas:(\d)/) || [])[1] || 0, glass:(s.match(/ glass:"(\w+)"/) || [])[1] }));
  const unlocks = [...SRC.matchAll(/^ +\{ key:'(\w+)', group:'[^']*', lock:'(\w)'/gm)].map(([, key, lock])=> ({ key, lock }));
  const drinks = [...SRC.matchAll(/^ *\{ key:"(\w+)", label:/gm)].map(([, key])=> ({ key }));
  const code = [cut("function olHash(", "\n"), cut("function pzRng(", "\n}"), cut("const DD_XMAS", "\n}"), "return ddSeats;"].join("\n");
  const t = new Function("OL_CAST", "UNLOCKS", "DRINKS", code)(cast, unlocks, drinks)(day, NAME);
  if(t.length!==3 || !t.every(b=> b.name && b.drink)) throw new Error("ddSeats gave no trio");
  return t;
}
function dayBots(day){
  try{ return pageSeats(day); }
  catch(e){ process.stderr.write(`Shared trio failed, using random names: ${e.message}\n`); return pickBots(); }
}
async function begin(r, day){
  const id = day || `practice-${new Date().toISOString().slice(0, 10)}-${r.code}`;
  saveSeat({ mode:MODE, day, id, code:r.code, token:r.token, done:false });
  G = { code:r.code, token:r.token, rec:loadRec(id, r.code) };
  return stateText(await wait(), "Game started.");
}
async function replayDays(){
  const today = (await rpc("cw_dd_board", { p_mode:"daily" })).day, out = [];
  for(let k = 60; k >= 1; k--){
    const day = shift(today, -k);
    const b = await rpc("cw_dd_board", { p_mode:"daily", p_day:day }).catch(()=> null);
    const rows = (b && b.rows) || [];
    if(rows.some(r=> !r.late && r.status!=="play") && !rows.some(r=> lc(r.name)===lc(NAME))) out.push(day);
  }
  return out;
}
async function replay(){
  for(const day of await replayDays()){
    let r = null;
    try{ r = await rpc("cw_dd_start", { p_mode:"daily", p_name:NAME, p_drink:DRINK, p_device:DEVICE, p_bots:dayBots(day), p_day:day, p_again:false }); }catch{ continue; }
    return begin(r, day);
  }
  const note = "There is no past Daily deal left that you haven't played. Stop.";
  saveSeat({ mode:MODE, done:true, note });
  return note;
}
async function startGame(){
  const s = loadSeat();
  if(s && s.mode===MODE && s.done) return s.note || "This run's game is over. Stop.";
  let b = null, day = null;
  if(MODE==="daily"){ b = await rpc("cw_dd_board", { p_mode:"daily" }); day = b.day; }
  if(s && s.mode===MODE && s.code && s.token && (MODE!=="daily" || s.day===day)){
    G = { code:s.code, token:s.token, rec:loadRec(s.id, s.code) };
    try{ await rpc("cw_ol_rejoin", { p_code:s.code, p_token:s.token }); }catch{}
    return stateText(await wait(), "Rejoined your game in progress.");
  }
  if(MODE==="daily"){
    const mine = (b.rows || []).find(r=> lc(r.name)===lc(NAME));
    if(mine){
      const note = mine.status==="play" ? `${NAME} has today's go in play from another run, with no seat here to rejoin. Stop.` : `${NAME} has already played today's deal. Stop.`;
      saveSeat({ mode:MODE, day, done:true, note });
      return note;
    }
    return begin(await rpc("cw_dd_start", { p_mode:"daily", p_name:NAME, p_drink:DRINK, p_device:DEVICE, p_bots:dayBots(day), p_day:null, p_again:false }), day);
  }
  if(MODE==="replay") return replay();
  const r = await rpc("cw_ol_create", { p_name:NAME, p_drink:DRINK, p_public:false, p_seats:4, p_cards:10, p_device:DEVICE });
  for(const x of pickBots()) await rpc("cw_ol_add_bot", { p_code:r.code, p_token:r.token, p_level:"hard", p_persona:"professor", p_drink:x.drink, p_name:x.name });
  await rpc("cw_ol_start", { p_code:r.code, p_token:r.token });
  return begin(r, null);
}
async function act(kind, fn, args, val){
  if(!G) return "Call start_game first.";
  const v = await view();
  if(v.status!=="play") return stateText(v);
  const lg = legal(v);
  if(!lg || lg.kind!==kind) return stateText(lg ? v : await wait(), `It isn't your turn to ${kind} right now.`);
  if(!lg.options.includes(val)) return stateText(v, `${val} isn't allowed here.`);
  let note = null;
  try{ await rpc(fn, { p_code:G.code, p_token:G.token, ...args }); }catch(e){ note = `The server said: ${e.message}`; }
  return stateText(await wait(), note);
}

function logLines(){ return readOr(join(NOTES, "log.jsonl"), "").split("\n").filter(Boolean).map(l=>{ try{ return JSON.parse(l); }catch{ return null; } }).filter(Boolean); }
function readPlaybook(){
  const pb = (readOr(join(NOTES, "playbook.md"), "") || readOr(join(ROOT, "opus", "seed-playbook.md"), "")).trim();
  const lines = pb ? pb.split("\n").filter(l=> l.trim()).length : 0;
  const trend = logLines().slice(-14).map(x=> `${x.day}${x.late ? " (played late)" : ""}: ${ord(x.place)} at the table with ${x.score}, ${x.board} of ${x.of} on the board${x.diff!=null ? `, vs the Hard bot in your seat ${x.diff >= 0 ? "+" : ""}${x.diff}` : ""}`);
  return `Mode: ${MODE}. Player: ${NAME}. Thinking effort this run: ${EFFORT} (the levels are low, medium, high, xhigh, max).\n\nPLAYBOOK (${lines} of ${PB_LINES} lines):\n${pb || "(empty: no playbook yet)"}\n\nRECENT DAILY RESULTS:\n${trend.join("\n") || "(none yet)"}`;
}
function savePlaybook(text){
  const t = String(text || "").replace(/\r/g, "").trim(), n = t.split("\n").filter(l=> l.trim()).length;
  if(!t) return "Refused: the playbook can't be empty.";
  if(n > PB_LINES || t.length > PB_CHARS) return `Refused: ${n} lines, ${t.length} characters. The cap is ${PB_LINES} lines and ${PB_CHARS} characters. Cut it and try again.`;
  mkdirSync(NOTES, { recursive:true });
  writeFileSync(join(NOTES, "playbook.md"), t + "\n");
  return `Saved (${n} lines).`;
}
function noteForToby(text){
  const t = String(text || "").replace(/\r/g, "").trim();
  if(!t) return "Refused: the note is empty.";
  if(t.length > 2000) return `Refused: ${t.length} characters. Keep it to 2000.`;
  const f = join(NOTES, "feedback.md"), id = (G && G.rec.id) || (loadSeat() || {}).id || "-";
  mkdirSync(NOTES, { recursive:true });
  writeFileSync(f, readOr(f, "") + `## ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · ${MODE} · ${id} · effort ${EFFORT}\n${t}\n\n`);
  return "Noted for Toby.";
}
function tableLine(h, cards, who){
  const np = h.bids.length, seq = [...Array(np).keys()].map(k=> (h.dealer + 1 + k) % np), cr = [];
  let top = null;
  seq.forEach(s=>{ const b = h.bids[s]; if(b==null) return; if(top && b > top.b && cards!==2 && top.b > cards / 3 && top.b + b > cards) cr.push(`${who(s)} crashed ${who(top.s)}`); if(!top || b > top.b) top = { s, b }; });
  return `${seq.map(s=> `${who(s)} bid ${h.bids[s] ?? "-"} took ${h.took?.[s] ?? "-"}`).join(", ")}${h.trumpsBy!=null ? `; ${who(h.trumpsBy)} named trumps` : ""}${cr.length ? `; ${cr.join(", ")}` : ""}`;
}
async function review(day){
  if(MODE==="practice") return "Practice mode: no review.";
  const today = (await rpc("cw_dd_board", { p_mode:"daily" })).day, d = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : MODE==="replay" ? ((G && G.rec.id) || (loadSeat() || {}).day || shift(today, -1)) : shift(today, -1);
  if(d >= today) return "Only past deals can be reviewed.";
  const [b, mix, bq, og] = await Promise.all([rpc("cw_dd_board", { p_mode:"daily", p_day:d }), rpc("cw_dd_mix", { p_day:d, p_seats:null }), rpc("cw_dd_bench_table", { p_day:d }).catch(()=> null), getJ(`/rest/v1/cw_online_games?select=players,bots,rounds,settings&settings->>daily=eq.${d}`)]);
  const bench = Array.isArray(bq) ? bq : [];
  const rows = (b.rows || []).filter(r=> !r.late && r.status!=="play" && lc(r.name)!==lc(NAME)), me = (b.rows || []).find(r=> lc(r.name)===lc(NAME) && r.status!=="play");
  const all = Array.isArray(mix) ? mix : [], mine = all.find(x=> !x.bot && lc(x.name)===lc(NAME));
  if(!me || !mine) return `You haven't finished ${d}'s deal: nothing to review.`;
  const st = mine.settings || {}, field = all.filter(x=> !x.bot && !x.late && lc(x.name)!==lc(NAME)), hard = all.find(x=> x.bot && x.name==="Hard bot");
  const bh = (b.bench || []).find(x=> x.level==="hard" && x.done), rk = 1 + rows.filter(r=> r.place < me.place || (r.place===me.place && r.score > me.score)).length;
  const rec = JSON.parse(readOr(recFile(d), "null"));
  const fset = new Set(field.map(x=> lc(x.name))), ppl = (Array.isArray(og) ? og : []).map(g=> ({ g, s:(g.players || []).findIndex((_, k)=> !(g.bots || [])[k]) })).map(x=> ({ ...x, name:(x.g.players || [])[x.s] })).filter(x=> x.s >= 0 && !(x.g.settings || {}).again && fset.has(lc(x.name)));
  const favg = field.length ? field.reduce((a, x)=> a + (x.rounds || []).reduce((s, r)=> s + score(r[1], r[2], st), 0), 0) / field.length : null;
  const L = [`Review of ${d}'s Daily deal. Everyone in your seat had the same cards.`];
  L.push(`You: ${ord(me.place)} at your table with ${me.score}; ${rk} of ${rows.length + 1} people on the board${me.late ? " (you played it late, so that is where you would have come)" : ""}.${favg!=null ? ` The other ${field.length} people averaged ${favg.toFixed(1)}.` : ""}`);
  L.push(bh ? `Hard bot in your seat: ${ord(bh.place)} with ${bh.score}. You minus the Hard bot: ${me.score - bh.score}.` : "The Hard bot benchmark hasn't run for that day.");
  (mine.rounds || []).forEach(([cards, bid, won], i)=>{
    const by = new Map();
    field.map(x=> (x.rounds || [])[i]).filter(Boolean).forEach(([, fb, fw])=>{ const g = by.get(fb) || { n:0, made:0, pts:0 }; g.n++; if(fb===fw) g.made++; g.pts += score(fb, fw, st); by.set(fb, g); });
    const fs = [...by].sort((a, z)=> a[0] - z[0]).map(([fb, g])=> `bid ${fb} x${g.n} (made ${g.made}, avg ${(g.pts / g.n).toFixed(1)})`).join("; ");
    const hr = hard && (hard.rounds || [])[i], h = rec && rec.hands && rec.hands[i];
    L.push(`Hand ${i + 1}, ${cards} cards${h && h.hand ? ` · your cards: ${handText(h.hand, h.trumps, true)}` : ""}${h && h.trumps ? ` · trumps ${SUIT[h.trumps]}` : ""}`);
    L.push(`  You bid ${bid}, took ${won}, ${score(bid, won, st)} pts. Others: ${fs || "nobody else"}.${hr ? ` Hard bot: bid ${hr[1]}, took ${hr[2]}.` : ""}`);
    const who = s=> rec && s===rec.me ? "you" : ((rec && rec.players) || []).find(p=> p.seat===s)?.name || `seat ${s}`;
    if(h && h.bids && h.dealer!=null && rec.players) L.push(`  Your table, in bidding order: ${tableLine(h, cards, who)}.`);
    const bt = bench[i];
    if(bt && Array.isArray(bt.bids) && bt.dealer!=null) L.push(`  Hard bot's table, same cards, in bidding order: ${tableLine({ bids:bt.bids, took:bt.tricks, dealer:bt.dealer, trumpsBy:bt.trumpsBy }, cards, s=> s===0 ? "Hard bot (your cards)" : `${who(s)}'s cards`)}${bt.trumps ? `; trumps ${SUIT[bt.trumps]}` : ""}.`);
    ppl.forEach(p=>{ const r = (p.g.rounds || [])[i]; if(r && Array.isArray(r.bids) && r.dealerIndex!=null) L.push(`  ${p.name}'s table: ${tableLine({ bids:r.bids, took:r.tricks, dealer:r.dealerIndex, trumpsBy:r.trumpsBy }, cards, s=> s===p.s ? `${p.name} (your cards)` : `${who(s)}'s cards`)}${r.trumps ? `; trumps ${SUIT[r.trumps]}` : ""}.`); });
  });
  const line = { day:d, place:me.place, score:me.score, board:rk, of:rows.length + 1, late:!!me.late, effort:(rec && rec.effort) || EFFORT, fieldAvg:favg==null ? null : +favg.toFixed(1), hard:bh ? { place:bh.place, score:bh.score } : null, diff:bh ? me.score - bh.score : null };
  mkdirSync(NOTES, { recursive:true });
  writeFileSync(join(NOTES, "log.jsonl"), [...logLines().filter(x=> x.day!==d), line].sort((a, z)=> a.day < z.day ? -1 : 1).map(x=> JSON.stringify(x)).join("\n") + "\n");
  return L.join("\n");
}

const TOOLS = [
  { name:"read_playbook", description:"Your mode, your playbook and your recent Daily deal results.", inputSchema:{ type:"object", properties:{} } },
  { name:"review_yesterday", description:"A past Daily deal you have finished, hand by hand: your bid and tricks beside how the people and the Hard bot did on the same cards, and every table's bids, trumps and crashes: yours, the Hard bot's and each person's.", inputSchema:{ type:"object", properties:{ day:{ type:"string", description:"Optional YYYY-MM-DD; default yesterday, or in replay mode the deal you just played." } } } },
  { name:"save_playbook", description:`Replace your playbook with this text (${PB_LINES} lines at most).`, inputSchema:{ type:"object", properties:{ text:{ type:"string" } }, required:["text"] } },
  { name:"note_for_toby", description:"Leave Toby a note on what he could change to help you play better: thinking time, missing information, the playbook's size, the tools. Once a run.", inputSchema:{ type:"object", properties:{ text:{ type:"string" } }, required:["text"] } },
  { name:"start_game", description:"Start today's game, or rejoin it if already in play. Returns the first position where it's your move.", inputSchema:{ type:"object", properties:{} } },
  { name:"state", description:"The table as you see it, after waiting for the bots to reach your move.", inputSchema:{ type:"object", properties:{} } },
  { name:"bid", description:"Bid how many tricks you'll take. Returns your next move.", inputSchema:{ type:"object", properties:{ bid:{ type:"integer", minimum:0, maximum:13 } }, required:["bid"] } },
  { name:"trumps", description:"Choose trumps after winning the bidding: S, H, D, C, or N for no trumps. Returns your next move.", inputSchema:{ type:"object", properties:{ suit:{ type:"string", enum:["S","H","D","C","N"] } }, required:["suit"] } },
  { name:"play", description:"Play a card, written rank then suit, such as TD for the ten of diamonds. Returns your next move.", inputSchema:{ type:"object", properties:{ card:{ type:"string" } }, required:["card"] } }
];
const HANDLERS = {
  read_playbook:()=> readPlaybook(),
  review_yesterday:a=> review(a.day),
  save_playbook:a=> savePlaybook(a.text),
  note_for_toby:a=> noteForToby(a.text),
  start_game:()=> startGame(),
  state:async ()=> G ? stateText(await wait()) : "Call start_game first.",
  bid:a=> act("bid", "cw_ol_bid", { p_bid:+a.bid }, +a.bid),
  trumps:a=>{ const s = String(a.suit || "").toUpperCase(); return act("trumps", "cw_ol_trumps", { p_suit:s }, s); },
  play:a=>{ const c = String(a.card || "").toUpperCase().replace(/\s/g, "").replace(/^10/, "T"); return act("play", "cw_ol_play", { p_card:c }, c); }
};

const send = m=> process.stdout.write(JSON.stringify(m) + "\n");
let chain = Promise.resolve();
const queue = f=>{ const p = chain.then(()=> f()); chain = p.catch(()=>{}); return p; };
async function handle(line){
  let m;
  try{ m = JSON.parse(line); }catch{ return; }
  const { id, method, params } = m;
  if(method==="initialize") return send({ jsonrpc:"2.0", id, result:{ protocolVersion:(params && params.protocolVersion) || "2025-06-18", capabilities:{ tools:{} }, serverInfo:{ name:"whist", version:"1.0.0" } } });
  if(method==="tools/list") return send({ jsonrpc:"2.0", id, result:{ tools:TOOLS } });
  if(method==="ping") return send({ jsonrpc:"2.0", id, result:{} });
  if(method==="tools/call"){
    const h = HANDLERS[params && params.name];
    if(!h) return send({ jsonrpc:"2.0", id, result:{ content:[{ type:"text", text:`No tool ${params && params.name}.` }], isError:true } });
    try{ const text = await queue(()=> h((params && params.arguments) || {})); send({ jsonrpc:"2.0", id, result:{ content:[{ type:"text", text:String(text) }] } }); }
    catch(e){ send({ jsonrpc:"2.0", id, result:{ content:[{ type:"text", text:`Error: ${e.message}. Call state to see where things stand.` }], isError:true } }); }
    return;
  }
  if(id!=null) send({ jsonrpc:"2.0", id, error:{ code:-32601, message:"Method not found" } });
}
let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", d=>{
  buf += d;
  let i;
  while((i = buf.indexOf("\n")) >= 0){ const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if(line) handle(line); }
});
