// @ts-nocheck
// cw-games (HANDOFF §30): the server referee for Black Maria, President, Shithead, Last Orders and Euchre. Their referees, views and bots are index.html's
// own, written between the games engine markers by tools/cwgames.mjs: never by hand. Re-run it and redeploy after any change to those functions.
const SB_URL = Deno.env.get("SUPABASE_URL");
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || (JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default);
const CORS = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-cw-pass, x-cw-admin", "Access-Control-Allow-Methods":"POST, OPTIONS" };

// >>> games engine: written by tools/cwgames.mjs from index.html; don't edit by hand.
const GM = (()=>{
function gmT(M){ const now = Date.now(), t = M.at ? now - M.at : null; M.at = now; return t; }
const OL_RANKS = "23456789TJQKA";
const olRank = c=> OL_RANKS.indexOf(c[0]);
function olTop(trick, tr){
  let w = null;
  for(const e of trick || []) if(!w || (e.c[1]===w.c[1] ? olRank(e.c) > olRank(w.c) : e.c[1]===tr)) w = e;
  return w;
}
function bShuffle(a){ for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; }
const BM_TR = "CDHSN", BM_K = 3, BM_CARDS = 10;
const BM_PASS = n=> n===5 ? [1, -1, 2, -2, 1] : [1, -1, 1, -1, 1];
const BM_LV = { easy:{ play:20, pass:6, smart:false, opass:false, ms:0, same:false }, medium:{ play:60, pass:30, smart:false, opass:false, ms:0, same:false }, hard:{ play:120, pass:120, smart:true, opass:false, ms:400, same:true } };
const bmPts = c=> c[1]==="H" ? 1 : c==="QS" ? 13 : c==="KS" || c==="AS" ? 10 : 0;
const bmShooter = p=>{ const w = p.filter(x=> x > 0); return w.length===1 ? p.findIndex(x=> x > 0) : -1; };
const bmTot = M=> M.players.map((_, s)=> M.rounds.reduce((a, r)=> a + r.pts[s], 0));
const bmMoonOpts = (tot, k)=> [...(tot[k] > 0 ? ["reset"] : []), "add"];
const bmMoonPts = (tot, k, ch)=> tot.map((t, s)=> ch==="reset" ? (s===k ? -t : 0) : ch==="add" && s!==k ? bmAll(tot.length) : 0);
const bmAll = n=> bmCards(n).reduce((a, x)=> a + bmPts(x), 0);
const bmPick = (tot, k)=> tot[k] > bmAll(tot.length) ? "reset" : "add";
const bmMoonVal = (tot, k)=>{ const g = Math.max(tot[k], bmAll(tot.length)); return tot.map((_, s)=> s===k ? -g : g); };
function bmCards(n){ const all = []; for(const r of OL_RANKS) for(const s of "CDHS") all.push(r + s); return all.slice(52 - BM_CARDS*n); }
function bmDeck(n){
  const d = bmCards(n), rnd = new Uint32Array(d.length); crypto.getRandomValues(rnd);
  for(let i=d.length-1;i>0;i--){ const j = rnd[i] % (i+1); [d[i],d[j]] = [d[j],d[i]]; }
  return d;
}
const bmTo = (M, s)=> (s + M.cur.dir + M.n) % M.n;
function bmLegal(h, trick){ const led = trick.length ? trick[0].c[1] : null, f = led ? h.filter(x=> x[1]===led) : []; return f.length ? f : h; }
function bmNew(players){
  const M = { bm:true, n:players.length, players, startDealer:Math.floor(Math.random()*players.length), roundIdx:0, rounds:[], status:"play", version:1,
    phase:"pass", turn:null, trick:[], trickNo:0, lastTrick:null, cur:null, timer:null, moving:null, kicked:null };
  bmDeal(M);
  return M;
}
function bmDeal(M){
  const n = M.n, dealer = (M.startDealer + M.roundIdx) % n, d = bmDeck(n), hands = Array.from({length:n}, ()=> []);
  for(let i=0;i<d.length;i++) hands[(dealer + 1 + i) % n].push(d[i]);
  M.cur = { dealerIndex:dealer, trumps:BM_TR[M.roundIdx], dir:BM_PASS(n)[M.roundIdx], deck:d, hands, dealt:hands.map(h=> h.slice()), passes:Array(n).fill(null),
    pts:Array(n).fill(0), tricks:Array(n).fill(0), plays:[], lead:(dealer + 1) % n, passMs:Array(n).fill(null), t0:Date.now() };
  Object.assign(M, { phase:"pass", turn:null, trick:[], trickNo:0 });
}
function bmPass(M, s, cards){
  if(M.status!=="play" || M.phase!=="pass") throw new Error("Not passing now.");
  const c = M.cur, h = c.hands[s];
  if(c.passes[s]) throw new Error("Already passed.");
  if(!Array.isArray(cards) || cards.length!==BM_K || new Set(cards).size!==BM_K || cards.some(x=> !h.includes(x))) throw new Error(`Pick ${BM_K} cards from your hand.`);
  if(cards.includes("QS")) throw new Error("The Q♠ can't be passed.");
  c.passes[s] = cards.slice();
  if(c.passMs) c.passMs[s] = Date.now() - c.t0;
  if(c.passes.every(Boolean)){
    for(let t=0;t<M.n;t++) c.hands[t] = c.hands[t].filter(x=> !c.passes[t].includes(x));
    for(let t=0;t<M.n;t++) c.hands[bmTo(M, t)].push(...c.passes[t]);
    Object.assign(M, { phase:"play", turn:c.lead, at:Date.now() });
  }
  M.version++;
}
function bmPlay(M, s, card){
  if(M.status!=="play" || M.phase!=="play" || M.turn!==s) throw new Error("Not your turn.");
  const c = M.cur, h = c.hands[s], i = h.indexOf(card);
  if(i < 0) throw new Error("That card isn't in your hand.");
  if(!bmLegal(h, M.trick).includes(card)) throw new Error("Follow suit.");
  h.splice(i, 1);
  M.trick.push({ s, c:card, t:gmT(M) });
  if(M.trick.length===M.n){
    const w = olTop(M.trick, c.trumps).s;
    for(const e of M.trick) c.pts[w] += bmPts(e.c);
    c.tricks[w]++;
    c.plays.push({ lead:M.trick[0].s, win:w, cards:M.trick });
    M.lastTrick = { r:M.roundIdx, no:M.trickNo, win:w, cards:M.trick };
    M.trick = []; M.trickNo++; M.turn = w;
    if(!c.hands[w].length){
      const k = bmShooter(c.pts);
      if(k >= 0 && bmMoonOpts(bmTot(M), k).length > 1) Object.assign(M, { phase:"moon", turn:k });
      else bmEnd(M, k, k < 0 ? null : bmPick(bmTot(M), k));
    }
  } else M.turn = (s + 1) % M.n;
  M.version++;
}
function bmEnd(M, k, ch){
  const c = M.cur, pts = k < 0 ? c.pts.slice() : bmMoonPts(bmTot(M), k, ch);
  M.rounds.push({ dealerIndex:c.dealerIndex, trumps:c.trumps, dir:c.dir, pts, took:c.pts.slice(), moon:k < 0 ? null : k, mc:ch, tricks:c.tricks.slice(), passes:c.passes.map(p=> p.slice()), dealt:c.dealt, passMs:c.passMs || null, plays:c.plays });
  M.roundIdx++;
  if(M.roundIdx >= BM_TR.length){ M.status = "done"; M.phase = null; M.turn = null; }
  else bmDeal(M);
}
function bmChoose(M, s, ch){
  if(M.status!=="play" || M.phase!=="moon" || M.turn!==s) throw new Error("Not your choice.");
  if(!bmMoonOpts(bmTot(M), s).includes(ch)) throw new Error("Reset to 0 or add the round to the rest.");
  bmEnd(M, s, ch);
  M.version++;
}
function bmAct(M, fn, a, s = 0){
  if(fn==="bm_pass") bmPass(M, s, a.p_cards);
  else if(fn==="cw_ol_play") bmPlay(M, s, a.p_card);
  else if(fn==="bm_moon") bmChoose(M, s, a.p_choice);
  else throw new Error("Not in Black Maria.");
}
function bmView(M, me = 0){
  const c = M.cur, n = M.n, play = M.phase==="play";
  return { bm:true, code:"Black Maria", status:M.status, public:false, maxSeats:n, settings:{}, version:M.version, now:Date.now(), deadline:null,
    players:M.players.map((p,i)=> ({ name:p.name, seat:i, host:i===me, drink:p.drink || null, bot:p.bot ? p.bot.level : null, away:false, timeouts:0, live:true, count:c.hands[i].length })),
    me, meName:M.players[me].name, isHost:true, hand:c.hands[me].slice(), roundIdx:M.roundIdx, startDealer:M.startDealer, rounds:M.rounds.map(({ plays, passMs, ...r })=> r),
    cards:BM_CARDS, dealer:c.dealerIndex, suit:c.trumps, trumps:play ? c.trumps : null, dir:c.dir, lead:c.lead, phase:M.phase, shoot:M.phase==="moon" ? M.turn : null, turn:M.status==="play" && play ? M.turn : null,
    trick:M.trick.slice(), trickNo:M.trickNo, lastTrick:M.lastTrick, pts:c.pts.slice(), tricks:c.tricks.slice(),
    passed:c.passes[me] ? c.passes[me].slice() : null, waiting:M.phase==="pass" ? c.passes.map((p, s)=> p ? -1 : s).filter(s=> s >= 0) : [],
    got:play ? c.passes[(me - c.dir + n) % n].slice() : null, gameId:null };
}
function bmSee(M, s){
  const c = M.cur, n = M.n, played = new Set(), voids = Array.from({length:n}, ()=> new Set()), fixed = Array.from({length:n}, ()=> []);
  for(const tk of [...c.plays.map(p=> p.cards), M.trick]){
    if(!tk.length) continue;
    const L = tk[0].c[1];
    for(const e of tk){ played.add(e.c); if(e.c[1]!==L) voids[e.s].add(L); }
  }
  if(M.phase==="play" && c.passes[s]) fixed[bmTo(M, s)] = c.passes[s].filter(x=> !played.has(x));
  return { played, voids, fixed };
}
function bmSample(M, s, see){
  const c = M.cur, n = M.n, mine = new Set(c.hands[s]), fx = new Set(see.fixed.flat());
  const pool = bmCards(n).filter(x=> !mine.has(x) && !see.played.has(x) && !fx.has(x));
  for(let tries=0; tries<40; tries++){
    const H = c.hands.map((h, t)=> t===s ? h.slice() : see.fixed[t].slice()), left = c.hands.map((h, t)=> t===s ? 0 : h.length - see.fixed[t].length);
    const ok = bShuffle(pool.slice()).every(x=>{
      let tot = 0;
      for(let t=0;t<n;t++) if(left[t] && (tries >= 30 || !see.voids[t].has(x[1]))) tot += left[t];
      if(!tot) return false;
      let r = Math.random()*tot;
      for(let t=0;t<n;t++){
        if(!left[t] || (tries < 30 && see.voids[t].has(x[1]))) continue;
        r -= left[t];
        if(r < 0){ H[t].push(x); left[t]--; return true; }
      }
      return false;
    });
    if(ok) return H;
  }
  return null;
}
function bmRoll(H, trick, turn, tr, pts0, smart, sd, tot){
  const n = H.length, pts = pts0.slice(), cost = y=> bmPts(y)*20 + olRank(y);
  const rnd = sd==null ? Math.random : ()=>{ sd = sd + 0x6D2B79F5 | 0; let q = Math.imul(sd ^ sd >>> 15, 1 | sd); q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q; return ((q ^ q >>> 14) >>> 0) / 4294967296; };
  let t = trick.slice();
  for(;;){
    if(t.length===n){ const w = olTop(t, tr).s; for(const e of t) pts[w] += bmPts(e.c); t = []; turn = w; }
    if(!t.length && !H[turn].length){ const k = bmShooter(pts); return k < 0 ? pts : bmMoonVal(tot, k); }
    const L = bmLegal(H[turn], t);
    let x = L[Math.floor(rnd()*L.length)];
    if(smart && t.length && L.length > 1){
      const lose = L.filter(y=> olTop([...t, { s:turn, c:y }], tr).s!==turn);
      if(lose.length) x = lose.reduce((a, y)=> cost(y) > cost(a) ? y : a);
      else if(t.length===n - 1) x = L.reduce((a, y)=> cost(y) > cost(a) ? y : a);
      else x = L.reduce((a, y)=> olRank(y) < olRank(a) ? y : a);
    }
    H[turn].splice(H[turn].indexOf(x), 1); t.push({ s:turn, c:x }); turn = (turn + 1) % n;
  }
}
function bmBotPlay(M, s, lv){
  const c = M.cur, legal = bmLegal(c.hands[s], M.trick), L = BM_LV[lv], t0 = Date.now();
  if(legal.length===1) return legal[0];
  const see = bmSee(M, s), sum = legal.map(()=> 0), tot = bmTot(M);
  for(let k=0;k<L.play;k++){
    if(L.ms && k >= 8 && Date.now() - t0 > L.ms) break;
    const D = bmSample(M, s, see), sd = L.same ? Math.floor(Math.random()*4294967296) : null;
    if(!D) break;
    legal.forEach((x, i)=>{ const H = D.map(a=> a.slice()); H[s].splice(H[s].indexOf(x), 1); sum[i] += bmRoll(H, [...M.trick, { s, c:x }], (s + 1) % M.n, c.trumps, c.pts, L.smart, sd, tot)[s]; });
  }
  let b = 0; sum.forEach((x, i)=>{ if(x < sum[b]) b = i; });
  return legal[b];
}
function bmBotPass(M, s, lv){
  const c = M.cur, n = M.n, h = c.hands[s], mine = new Set(h), pool = bmCards(n).filter(x=> !mine.has(x)), combos = [], L = BM_LV[lv], t0 = Date.now();
  const worst = x=> x.slice().sort((a, b)=> bmPts(b) - bmPts(a) || olRank(b) - olRank(a)).slice(0, BM_K);
  const can = x=> x.filter(y=> y!=="QS"), hp = can(h);
  for(let i=0;i<hp.length;i++) for(let j=i+1;j<hp.length;j++) for(let k=j+1;k<hp.length;k++) combos.push([hp[i], hp[j], hp[k]]);
  const sum = combos.map(()=> 0), tot = bmTot(M);
  for(let k=0;k<L.pass;k++){
    if(L.ms && k >= 2 && Date.now() - t0 > L.ms) break;
    const P = bShuffle(pool.slice()), D = c.hands.map((x, t)=> t===s ? null : P.splice(0, x.length)), out = D.map(x=> x ? (L.opass ? worst(can(x)) : bShuffle(can(x)).slice(0, BM_K)) : null), sd = L.same ? Math.floor(Math.random()*4294967296) : null;
    combos.forEach((cb, i)=>{
      const H = D.map((x, t)=> t===s ? h.filter(y=> !cb.includes(y)) : x.filter(y=> !out[t].includes(y)));
      for(let t=0;t<n;t++) H[(t + c.dir + n) % n].push(...(t===s ? cb : out[t]));
      sum[i] += bmRoll(H, [], c.lead, c.trumps, Array(n).fill(0), L.smart, sd, tot)[s];
    });
  }
  let b = 0; sum.forEach((x, i)=>{ if(x < sum[b]) b = i; });
  return combos[b];
}
function bmBotMove(M){
  const c = M.cur, s = M.phase==="pass" ? c.passes.findIndex((p, t)=> !p && !!M.players[t].bot) : M.turn, lv = M.players[s].bot.level;
  try{
    if(M.phase==="pass") bmPass(M, s, bmBotPass(M, s, lv));
    else if(M.phase==="moon") bmChoose(M, s, bmPick(bmTot(M), s));
    else bmPlay(M, s, bmBotPlay(M, s, lv));
  }catch(e){
    console.warn("Black Maria bot move failed, playing safe:", e);
    if(M.phase==="pass"){ if(!c.passes[s]) bmPass(M, s, c.hands[s].filter(x=> x!=="QS").slice(0, BM_K)); }
    else if(M.phase==="moon"){ if(M.turn===s) bmChoose(M, s, bmMoonOpts(bmTot(M), s)[0]); }
    else if(M.turn===s) bmPlay(M, s, bmLegal(c.hands[s], M.trick)[0]);
  }
}
const PD_RANKS = "3456789TJQKA2";
const PD_SUITS = "CDHS";
const pdRank = c=> PD_RANKS.indexOf(c[0]);
const pdRw = c=> c[0]==="T" ? "10" : c[0];
const pdCards = ()=> [...PD_RANKS].flatMap(r=> [...PD_SUITS].map(s=> r + s));
const pdSort = h=> h.slice().sort((a, b)=> pdRank(a) - pdRank(b) || PD_SUITS.indexOf(a[1]) - PD_SUITS.indexOf(b[1]));
const pdBest = (h, k)=> pdSort(h).reverse().slice(0, k);
const pdTitle = (k, n)=> k < 0 ? "" : ["Landlord", "Regular", "Local", "Punter", "Half Pint", "Lightweight", "Designated Driver"][({ 3:[0, 3, 6], 4:[0, 1, 5, 6], 5:[0, 1, 3, 5, 6], 6:[0, 1, 2, 3, 5, 6], 7:[0, 1, 2, 3, 4, 5, 6] })[n]?.[k]] || "";
function pdDeck(){
  const d = pdCards(), rnd = new Uint32Array(d.length); crypto.getRandomValues(rnd);
  for(let i=d.length-1;i>0;i--){ const j = rnd[i] % (i+1); [d[i],d[j]] = [d[j],d[i]]; }
  return d;
}
function pdGroups(h){ const g = new Map(); for(const c of pdSort(h)){ if(!g.has(c[0])) g.set(c[0], []); g.get(c[0]).push(c); } return [...g.values()]; }
function pdCheck(top, cs){
  if(!Array.isArray(cs) || !cs.length) return "Pick a card.";
  if(cs.length > 4 || new Set(cs).size!==cs.length || cs.some(c=> typeof c!=="string" || c.length!==2 || pdRank(c) < 0 || !PD_SUITS.includes(c[1]))) return "That isn't a play.";
  if(cs.some(c=> c[0]!==cs[0][0])) return "Play cards of one rank.";
  if(!top) return "";
  if(cs.length!==top.cs.length) return `Play ${top.cs.length===1 ? "a single card" : top.cs.length + " cards"}, or pass.`;
  return pdRank(cs[0]) >= pdRank(top.cs[0]) ? "" : "Play the same or a higher rank, or pass.";
}
function pdNew(players, nHands){
  const M = { pd:true, n:players.length, players, nHands, startDealer:Math.floor(Math.random()*players.length), roundIdx:0, rounds:[], status:"play", version:1,
    phase:"pd", turn:null, trick:[], trickNo:0, lastTrick:null, cur:null, timer:null, moving:null, kicked:null };
  pdDeal(M);
  return M;
}
function pdDeal(M){
  const n = M.n, dealer = (M.startDealer + M.roundIdx) % n, d = pdDeck(), hands = Array.from({length:n}, ()=> []), prev = M.rounds.at(-1), swaps = [];
  for(let i=0;i<d.length;i++) hands[(dealer + 1 + i) % n].push(d[i]);
  const dealt = hands.map(h=> h.slice());
  if(prev){
    const o = prev.order;
    for(const [from, to, k] of n < 4 ? [[o[n - 1], o[0], 2]] : [[o[n - 1], o[0], 2], [o[n - 2], o[1], 1]]){
      const cs = pdBest(hands[from], k);
      hands[from] = hands[from].filter(x=> !cs.includes(x)); hands[to].push(...cs);
      swaps.push({ from, to, k, cs, auto:true }, { from:to, to:from, k, cs:null, auto:false });
    }
  }
  const lead = prev ? prev.order[n - 1] : (dealer + 1) % n;
  M.cur = { dealerIndex:dealer, hands, dealt, swaps, out:[], passed:Array(n).fill(false), ap:Array(n).fill(false), pile:[], lastBy:null, lead, plays:0, log:[], t0:Date.now() };
  Object.assign(M, { phase:prev ? "swap" : "pd", turn:prev ? null : lead, trick:[], trickNo:0, at:Date.now() });
}
function pdGive(M, s, cards){
  if(M.status!=="play" || M.phase!=="swap") throw new Error("Not swapping now.");
  const c = M.cur, w = c.swaps.find(x=> !x.auto && x.from===s && !x.cs), h = c.hands[s];
  if(!w) throw new Error("Nothing for you to give.");
  if(!Array.isArray(cards) || cards.length!==w.k || new Set(cards).size!==w.k || cards.some(x=> !h.includes(x))) throw new Error(`Pick ${w.k} card${w.k===1 ? "" : "s"} from your hand.`);
  w.cs = cards.slice();
  if(c.t0) w.t = Date.now() - c.t0;
  if(c.swaps.every(x=> x.cs)){
    for(const x of c.swaps) if(!x.auto){ c.hands[x.from] = c.hands[x.from].filter(y=> !x.cs.includes(y)); c.hands[x.to].push(...x.cs); }
    Object.assign(M, { phase:"pd", turn:c.lead, at:Date.now() });
  }
  M.version++;
}
function pdPlay(M, s, cards){
  if(M.status!=="play" || M.phase!=="pd" || M.turn!==s) throw new Error("Not your turn.");
  const c = M.cur, h = c.hands[s], top = c.pile.at(-1) || null;
  if(!Array.isArray(cards) || cards.some(x=> !h.includes(x))) throw new Error("Those cards aren't in your hand.");
  const no = pdCheck(top, cards);
  if(no) throw new Error(no);
  c.hands[s] = h.filter(x=> !cards.includes(x));
  const j = c.pile.length;
  c.pile.push({ s, cs:cards.slice() });
  cards.forEach((x, i)=> M.trick.push({ s, c:x, j, i, k:cards.length }));
  c.lastBy = s; c.plays++;
  (c.log ||= []).push({ s, cs:cards.slice(), t:gmT(M) });
  if(!c.hands[s].length) c.out.push(s);
  let run = 0;
  for(let k=c.pile.length - 1;k >= 0 && c.pile[k].cs[0][0]===cards[0][0];k--) run += c.pile[k].cs.length;
  if(c.hands.filter(x=> x.length).length < 2) pdEnd(M);
  else if(run >= 4) pdClear(M, true);
  else pdNext(M, s, !!top && pdRank(cards[0])===pdRank(top.cs[0]));
  M.version++;
}
function pdCanGo(top, h){ return pdGroups(h).some(g=> g.length >= top.cs.length && !pdCheck(top, g.slice(0, top.cs.length))); }
function pdPass(M, s){
  if(M.status!=="play" || M.phase!=="pd" || M.turn!==s) throw new Error("Not your turn.");
  const c = M.cur;
  if(!c.pile.length) throw new Error("You're on lead: play something.");
  c.passed[s] = true;
  (c.log ||= []).push({ s, cs:null, t:gmT(M) });
  pdNext(M, s);
  M.version++;
}
function pdNext(M, s, skip){
  const c = M.cur, n = M.n, top = c.pile.at(-1), q = [];
  c.skip = null;
  for(let k=1;k<n;k++){ const t = (s + k) % n; if(t!==c.lastBy && c.hands[t].length && !c.passed[t]) q.push(t); }
  if(skip && q.length > 1) c.skip = { s, who:q.shift() };
  for(const t of q){
    if(!top || pdCanGo(top, c.hands[t])){ M.turn = t; return; }
    c.passed[t] = true; (c.ap ||= Array(n).fill(false))[t] = true;
    (c.log ||= []).push({ s:t, cs:null, t:gmT(M), auto:true });
  }
  const sk = c.skip;
  pdClear(M);
  c.skip = sk;
}
function pdClear(M, burn){
  const c = M.cur, n = M.n, w = c.lastBy;
  M.lastTrick = { r:M.roundIdx, no:M.trickNo, win:w, cards:M.trick, burn:!!burn, ap:(c.ap || []).slice() };
  let lead = w;
  for(let k=0;k<n && !c.hands[lead].length;k++) lead = (w + k + 1) % n;
  Object.assign(c, { pile:[], passed:Array(n).fill(false), ap:Array(n).fill(false), skip:null });
  Object.assign(M, { trick:[], trickNo:M.trickNo + 1, turn:lead });
}
function pdEnd(M){
  const c = M.cur, n = M.n, left = c.hands.findIndex(x=> x.length);
  if(left >= 0) c.out.push(left);
  const pts = Array(n).fill(0);
  c.out.forEach((s, k)=>{ pts[s] = n - 1 - k; });
  M.rounds.push({ dealerIndex:c.dealerIndex, order:c.out.slice(), pts, swaps:c.swaps.map(w=> ({ ...w, cs:w.cs.slice() })), dealt:c.dealt, log:c.log || [] });
  M.lastTrick = { r:M.roundIdx, no:M.trickNo, win:c.lastBy, cards:M.trick, end:true };
  M.trick = []; M.roundIdx++;
  if(M.roundIdx >= M.nHands){ M.status = "done"; M.phase = null; M.turn = null; }
  else pdDeal(M);
}
function pdAct(M, fn, a, s = 0){
  if(fn==="pd_play") pdPlay(M, s, a.p_cards);
  else if(fn==="pd_pass") pdPass(M, s);
  else if(fn==="pd_give") pdGive(M, s, a.p_cards);
  else throw new Error("Not in President.");
}
function pdView(M, me = 0){
  const c = M.cur, n = M.n, R = M.rounds, prev = R.at(-1), top = c.pile.at(-1) || null, sw = M.phase==="swap";
  const myGive = c.swaps.find(w=> !w.auto && w.from===me);
  return { pd:true, code:"President", status:M.status, public:false, maxSeats:n, settings:{}, version:M.version, now:Date.now(), deadline:null,
    players:M.players.map((p,i)=> ({ name:p.name, seat:i, host:i===me, drink:p.drink || null, bot:p.bot ? p.bot.level : null, away:false, timeouts:0, live:true, count:c.hands[i].length })),
    me, meName:M.players[me].name, isHost:true, hand:c.hands[me].slice(), roundIdx:M.roundIdx, nHands:M.nHands, startDealer:M.startDealer, rounds:R.map(({ log, ...r })=> r),
    dealer:c.dealerIndex, phase:M.phase, turn:M.status==="play" && !sw ? M.turn : null, trick:M.trick.slice(), trickNo:M.trickNo, lastTrick:M.lastTrick, trumps:null,
    top:top ? { s:top.s, cs:top.cs.slice() } : null, passed:c.passed.slice(), ap:c.ap ? c.ap.slice() : null, out:c.out.slice(), plays:c.plays, skip:c.skip || null,
    titles:prev ? Array.from({length:n}, (_, s)=> pdTitle(prev.order.indexOf(s), n)) : null,
    give:sw && myGive && !myGive.cs ? { k:myGive.k, to:myGive.to } : null, owing:sw ? c.swaps.filter(w=> !w.auto && !w.cs).map(w=> w.from) : [],
    moves:c.swaps.filter(w=> w.cs && (w.from===me || (w.to===me && (w.auto || !sw)))).map(w=> ({ ...w, cs:w.cs.slice() })), gameId:null };
}
const PD_LV = {
  easy:{ single:false, exact:false, twos:false, hold:0, keep2:0, pass:.08, end2:false, give1:false, boss:false, burn:false, mc:0, ms:0 },
  medium:{ single:false, exact:true, twos:false, hold:0, keep2:0, pass:0, end2:false, give1:true, boss:false, burn:true, mc:0, ms:0 },
  hard:{ single:false, exact:true, twos:true, hold:0, keep2:6, pass:0, end2:false, give1:true, boss:true, burn:true, mc:120, ms:800 }
};
function pdBotGive(h, k, lv){
  const cnt = {}; for(const c of h) cnt[c[0]] = (cnt[c[0]] || 0) + 1;
  return h.slice().sort((a, b)=> ((PD_LV[lv] || PD_LV.hard).give1 ? (cnt[a[0]] > 1) - (cnt[b[0]] > 1) : 0) || pdRank(a) - pdRank(b)).slice(0, k);
}
function pdRoll(S, n, me, ro, mv){
  const M = { cur:S };
  const clear = ()=>{ const w = S.lastBy; let lead = w; for(let k=0;k<n && !S.hands[lead].length;k++) lead = (w + k + 1) % n; S.pile = []; S.passed = Array(n).fill(false); S.turn = lead; };
  const next = (t, skip)=>{
    const q = [];
    for(let k=1;k<n;k++){ const u = (t + k) % n; if(u!==S.lastBy && S.hands[u].length && !S.passed[u]) q.push(u); }
    if(skip && q.length > 1) q.shift();
    if(q.length){ S.turn = q[0]; return; }
    clear();
  };
  for(let g=0;g<500;g++){
    const k = S.out.indexOf(me);
    if(k >= 0) return n - 1 - k;
    if(S.hands.filter(x=> x.length).length < 2) return 0;
    const t = S.turn, top = S.pile.at(-1);
    let cs = g ? pdBotPlay(M, t, ro) : mv;
    if(!cs && !top) cs = pdSort(S.hands[t]).slice(0, 1);
    if(!cs){ S.passed[t] = true; next(t); continue; }
    S.hands[t] = S.hands[t].filter(x=> !cs.includes(x));
    S.pile.push({ s:t, cs }); S.log.push({ s:t, cs }); S.lastBy = t;
    if(!S.hands[t].length) S.out.push(t);
    if(S.hands.filter(x=> x.length).length < 2) continue;
    let run = 0;
    for(let j=S.pile.length - 1;j >= 0 && S.pile[j].cs[0][0]===cs[0][0];j--) run += S.pile[j].cs.length;
    if(run >= 4) clear(); else next(t, !!top && cs[0][0]===top.cs[0][0]);
  }
  return (n - 1)/2;
}
function pdBotMC(M, s, L){
  const c = M.cur, n = M.n, h = c.hands[s], top = c.pile.at(-1), ro = { ...L, mc:0, pass:0 }, t0 = Date.now(), cand = [];
  if(!top) for(const g of pdGroups(h)) cand.push(g);
  else { const k = top.cs.length; for(const g of pdGroups(h)) if(g.length >= k && pdRank(g[0]) >= pdRank(top.cs[0])) cand.push(g.slice(0, k)); if(cand.length) cand.push(null); }
  if(cand.length < 2) return cand[0] || null;
  const fin = cand.find(cs=> cs && cs.length===h.length);
  if(fin) return fin;
  const rule = pdBotPlay(M, s, ro), key = cs=> cs ? cs.join() : "", gone = new Set(h), known = Array.from({length:n}, ()=> []);
  for(const e of c.log || []) if(e.cs) e.cs.forEach(x=> gone.add(x));
  for(const w of c.swaps || []) if(w.from===s && w.cs) for(const x of w.cs) if(!gone.has(x)){ known[w.to].push(x); gone.add(x); }
  const pool = pdCards().filter(x=> !gone.has(x)), sum = cand.map(()=> 0);
  for(let k=0;k<L.mc;k++){
    if(L.ms && k >= 8 && Date.now() - t0 > L.ms) break;
    const P = bShuffle(pool.slice()), H = c.hands.map((x, t)=> t===s ? h : [...known[t], ...P.splice(0, x.length - known[t].length)]);
    cand.forEach((cs, i)=>{ sum[i] += pdRoll({ hands:H.map(x=> x.slice()), pile:c.pile.slice(), log:(c.log || []).slice(), passed:c.passed.slice(), lastBy:c.lastBy, out:c.out.slice(), turn:s }, n, s, ro, cs); });
  }
  let b = Math.max(0, cand.findIndex(cs=> key(cs)===key(rule)));
  sum.forEach((x, i)=>{ if(x > sum[b]) b = i; });
  return cand[b];
}
function pdBotPlay(M, s, lv){
  const L = typeof lv==="object" ? lv : PD_LV[lv] || PD_LV.hard, c = M.cur, h = c.hands[s], G = pdGroups(h), top = c.pile.at(-1), two = g=> g[0][0]==="2", seen = {};
  if(L.mc) return pdBotMC(M, s, L);
  if(L.boss){ for(const x of h) seen[x[0]] = (seen[x[0]] || 0) + 1; for(const e of c.log || []) if(e.cs) for(const x of e.cs) seen[x[0]] = (seen[x[0]] || 0) + 1; }
  const boss = (q, k)=> [...PD_RANKS.slice(PD_RANKS.indexOf(q))].every(r=> 4 - (seen[r] || 0) < k);
  const plan = (g, k)=> pdGroups(h.filter(x=> !g.slice(0, k).includes(x))).filter(x=> !boss(x[0][0], x.length)).length <= 1;
  if(!top){
    if(G.length===1) return G[0];
    if(L.boss){ const b = G.find(g=> boss(g[0][0], g.length) && plan(g, g.length)); if(b) return b; }
    if(L.end2 && G.length===2 && two(G[1])) return G[1];
    const g = G.find(x=> !two(x)) || G[0];
    return L.single ? [g[0]] : g;
  }
  const k = top.cs.length, ok = G.filter(g=> g.length >= k && pdRank(g[0]) >= pdRank(top.cs[0]));
  if(!ok.length) return null;
  const fin = ok.find(g=> g.length===k && k===h.length);
  if(fin) return fin;
  if(L.burn){
    let run = 0;
    for(let j=c.pile.length - 1;j >= 0 && c.pile[j].cs[0][0]===top.cs[0][0];j--) run += c.pile[j].cs.length;
    const b = ok.find(g=> g[0][0]===top.cs[0][0]);
    if(b && run + k >= 4) return b.slice(0, k);
  }
  if(L.boss){ const b = ok.find(g=> boss(g[0][0], k) && plan(g, k)); if(b) return b.slice(0, k); }
  if(L.pass && Math.random() < L.pass) return null;
  let g = L.exact ? ok.find(x=> x.length===k && !(L.twos && two(x))) : null;
  if(!g && (!L.hold || h.length <= L.hold)) g = ok[0];
  if(g && L.keep2 && two(g) && h.length > L.keep2) g = null;
  return g ? g.slice(0, k) : null;
}
function pdDue(M){
  if(M.phase==="swap"){ const w = M.cur.swaps.find(x=> !x.auto && !x.cs && !!M.players[x.from].bot); return w ? w.from : -1; }
  return M.turn!=null && M.players[M.turn].bot ? M.turn : -1;
}
function pdBotMove(M){
  const c = M.cur, s = pdDue(M), w = M.phase==="swap" ? c.swaps.find(x=> !x.auto && !x.cs && x.from===s) : null, lv = M.players[s].bot.level;
  try{
    if(w) pdGive(M, s, pdBotGive(c.hands[s], w.k, lv));
    else { const cs = pdBotPlay(M, s, lv); if(cs) pdPlay(M, s, cs); else pdPass(M, s); }
  }catch(e){
    console.warn("President bot move failed, playing safe:", e);
    if(w){ if(!w.cs) pdGive(M, s, c.hands[s].slice(0, w.k)); }
    else if(M.phase==="pd" && M.turn===s){ if(M.cur.pile.length) pdPass(M, s); else pdPlay(M, s, pdSort(M.cur.hands[s]).slice(0, 1)); }
  }
}
const SH_K = 3;
const shRank = c=> OL_RANKS.indexOf(c[0]);
const shVal = c=> c[0]==="T" ? 14 : c[0]==="2" ? 13 : shRank(c);
const shSort = h=> h.slice().sort((a, b)=> shVal(a) - shVal(b) || "CDHS".indexOf(a[1]) - "CDHS".indexOf(b[1]));
const shTop = trick=> trick.length ? trick[trick.length - 1].c : null;
const shGoes = (top, c)=> c[0]==="2" || c[0]==="T" || !top || (top[0]==="7" ? shRank(c) <= shRank(top) : shRank(c) >= shRank(top));
function shCheck(top, cs){
  if(!Array.isArray(cs) || !cs.length) return "Pick a card.";
  if(new Set(cs).size!==cs.length || cs.some(c=> typeof c!=="string" || c.length!==2 || shRank(c) < 0 || !"CDHS".includes(c[1]))) return "That isn't a play.";
  if(cs.some(c=> c[0]!==cs[0][0])) return "Play cards of one rank.";
  return shGoes(top, cs[0]) ? "" : top[0]==="7" ? "Play a 7 or lower, a 2 or a 10." : `Play a ${pdRw(top)} or higher, a 2 or a 10.`;
}
function shGroups(h){ const g = new Map(); for(const c of shSort(h)){ if(!g.has(c[0])) g.set(c[0], []); g.get(c[0]).push(c); } return [...g.values()]; }
function shNew(players){
  const n = players.length, d = pdDeck(), take = ()=> Array.from({length:n}, ()=> d.splice(0, SH_K)), down = take(), up = take(), hands = take(), cp = R=> R.map(x=> x.slice());
  return { sh:true, n, players, dealer:Math.floor(Math.random()*n), down, up, hands, deck:d, dealt:{ down:cp(down), up:cp(up), hands:cp(hands), deck:d.slice() }, log:[], t0:Date.now(),
    ready:Array(n).fill(false), out:[], status:"play", phase:"swap", version:1, dir:1, fx:null,
    turn:null, trick:[], trickNo:0, lastTrick:null, roundIdx:0, rounds:[], plays:0, burns:0, flip:null, shithead:null, timer:null, moving:null, kicked:null };
}
function shSwap(M, s, h, u){
  if(M.status!=="play" || M.phase!=="swap" || M.ready[s]) throw new Error("Not swapping now.");
  const H = M.hands[s], U = M.up[s], i = H.indexOf(h), j = U.indexOf(u);
  if(i < 0 || j < 0) throw new Error("Swap a card in your hand with one face up.");
  H[i] = u; U[j] = h;
  M.version++;
}
function shReady(M, s){
  if(M.status!=="play" || M.phase!=="swap" || M.ready[s]) throw new Error("Not swapping now.");
  M.ready[s] = true;
  (M.log ||= []).push({ s, k:"ready", up:M.up[s].slice(), t:M.t0 ? Date.now() - M.t0 : null });
  if(M.ready.every(Boolean)) Object.assign(M, { phase:"sh", turn:(M.dealer + 1) % M.n, at:Date.now() });
  M.version++;
}
const shSrc = (M, s)=> M.hands[s].length ? "hand" : M.up[s].length ? "up" : M.down[s].length ? "down" : null;
const shFrom = (M, s)=> M.hands[s].length ? M.hands[s] : M.up[s];
function shCan(M, s){ const top = shTop(M.trick); return shSrc(M, s)==="down" || shFrom(M, s).some(c=> shGoes(top, c)); }
function shNext(M, s, skip = 0){
  const d = M.dir || 1, past = [];
  let t = s;
  for(let j=0;j<=skip;j++){
    for(let k=1;k<=M.n;k++){ const u = ((t + d*k) % M.n + M.n) % M.n; if(!M.out.includes(u)){ t = u; break; } }
    if(j < skip) past.push(t);
  }
  M.turn = t;
  return past;
}
function shOut(M, s){
  if(shSrc(M, s) || M.out.includes(s)) return false;
  M.out.push(s);
  const left = M.players.map((_, t)=> t).filter(t=> !M.out.includes(t));
  if(left.length > 1) return false;
  M.out.push(left[0]);
  if(M.trick.length){ M.lastTrick = { r:0, no:M.trickNo, win:s, cards:M.trick }; M.trickNo++; }
  if(M.lastTrick) M.lastTrick = { ...M.lastTrick, end:true };
  Object.assign(M, { trick:[], status:"done", phase:null, turn:null, shithead:left[0] });
  return true;
}
function shLay(M, s, cs){
  const j = M.trick.length ? M.trick[M.trick.length - 1].j + 1 : 0, h = M.hands[s];
  cs.forEach((c, i)=> M.trick.push({ s, c, j, i, k:cs.length }));
  M.plays++;
  while(h.length < SH_K && M.deck.length) h.push(M.deck.shift());
  const t = M.trick, r = t[t.length - 1].c[0];
  let same = 0;
  for(let i=t.length-1;i>=0 && t[i].c[0]===r;i--) same++;
  const burn = r==="T" || same >= 4;
  M.fx = null;
  if(burn){ M.lastTrick = { r:0, no:M.trickNo, win:s, cards:t, burn:true }; M.trick = []; M.trickNo++; M.burns++; }
  else if(r==="7") M.fx = { s, k:"low" };
  if(shOut(M, s)) return;
  // Called at 500 plays (§29): the seats still in finish by cards left, fewest first, ties to the seat sooner to play; the most is the Shithead.
  if(M.plays >= 500){
    const held = t=> M.hands[t].length + M.up[t].length + M.down[t].length, far = t=> ((t - s)*(M.dir || 1) % M.n + M.n) % M.n || M.n;
    const left = M.players.map((_, t)=> t).filter(t=> !M.out.includes(t)).sort((a, b)=> held(a) - held(b) || far(a) - far(b));
    M.out.push(...left);
    if(M.trick.length){ M.lastTrick = { r:0, no:M.trickNo, win:s, cards:M.trick }; M.trickNo++; }
    if(M.lastTrick) M.lastTrick = { ...M.lastTrick, end:true };
    Object.assign(M, { trick:[], status:"done", phase:null, turn:null, fx:null, shithead:left[left.length - 1], called:true });
    return;
  }
  if(burn && !M.out.includes(s)) M.turn = s;
  else { const past = shNext(M, s, !burn && r==="8" ? cs.length : 0); if(past.length) M.fx = { s, k:"skip", who:past }; }
}
function shPlay(M, s, cs){
  if(M.status!=="play" || M.phase!=="sh" || M.turn!==s) throw new Error("Not your turn.");
  const src = shSrc(M, s);
  if(src==="down") throw new Error("Flip a face-down card.");
  const F = shFrom(M, s);
  if(!Array.isArray(cs) || cs.some(c=> !F.includes(c))) throw new Error(src==="up" ? "Play from your face-up cards." : "Those cards aren't in your hand.");
  const no = shCheck(shTop(M.trick), cs);
  if(no) throw new Error(no);
  if(src==="hand") M.hands[s] = F.filter(c=> !cs.includes(c)); else M.up[s] = F.filter(c=> !cs.includes(c));
  M.flip = null;
  (M.log ||= []).push({ s, k:"play", cs:cs.slice(), from:src, t:gmT(M) });
  shLay(M, s, cs);
  M.version++;
}
function shTake(M, s){
  M.fx = null;
  M.hands[s].push(...M.trick.map(e=> e.c));
  M.lastTrick = { r:0, no:M.trickNo, win:s, cards:M.trick, pick:true };
  M.trick = []; M.trickNo++;
  shNext(M, s);
}
function shPick(M, s){
  if(M.status!=="play" || M.phase!=="sh" || M.turn!==s) throw new Error("Not your turn.");
  if(!M.trick.length) throw new Error("The pile is empty: play anything.");
  if(shCan(M, s)) throw new Error("You can play: pick up only when nothing goes.");
  M.flip = null;
  (M.log ||= []).push({ s, k:"pick", n:M.trick.length, t:gmT(M) });
  shTake(M, s);
  M.version++;
}
function shFlip(M, s, i){
  if(M.status!=="play" || M.phase!=="sh" || M.turn!==s) throw new Error("Not your turn.");
  if(shSrc(M, s)!=="down") throw new Error("Play your other cards first.");
  const D = M.down[s];
  if(!Number.isInteger(i) || i < 0 || i >= D.length) throw new Error("Pick a face-down card.");
  const c = D.splice(i, 1)[0], ok = shGoes(shTop(M.trick), c);
  M.flip = { s, c, ok };
  (M.log ||= []).push({ s, k:"flip", c, ok, t:gmT(M) });
  if(ok) shLay(M, s, [c]);
  else { M.trick.push({ s, c, j:M.trick.length ? M.trick[M.trick.length - 1].j + 1 : 0, i:0, k:1 }); shTake(M, s); }
  M.version++;
}
function shAct(M, fn, a, s = 0){
  if(fn==="sh_swap") shSwap(M, s, a.p_hand, a.p_up);
  else if(fn==="sh_ready") shReady(M, s);
  else if(fn==="sh_play") shPlay(M, s, a.p_cards);
  else if(fn==="sh_pick") shPick(M, s);
  else if(fn==="sh_flip") shFlip(M, s, a.p_i);
  else throw new Error("Not in Shithead.");
}
function shView(M, me = 0){
  const n = M.n, live = M.status==="play" && M.phase==="sh";
  return { sh:true, code:"Shithead", status:M.status, public:false, maxSeats:n, settings:{}, version:M.version, now:Date.now(), deadline:null,
    players:M.players.map((p, i)=> ({ name:p.name, seat:i, host:i===me, drink:p.drink || null, bot:p.bot ? p.bot.level : null, away:false, timeouts:0, live:true, count:M.hands[i].length, up:M.up[i].slice(), down:M.down[i].length })),
    me, meName:M.players[me].name, isHost:true, hand:M.hands[me].slice(), up:M.up[me].slice(), down:M.down[me].length, src:shSrc(M, me), deck:M.deck.length,
    roundIdx:0, rounds:[], dealer:M.dealer, phase:M.phase, turn:live ? M.turn : null, trick:M.trick.slice(), trickNo:M.trickNo, lastTrick:M.lastTrick, trumps:null,
    top:shTop(M.trick), can:live && M.turn===me ? shCan(M, me) : false, ready:M.ready.slice(), out:M.out.slice(), plays:M.plays, burns:M.burns, flip:M.flip, fx:M.fx || null, dir:M.dir || 1, shithead:M.shithead, called:!!M.called, gameId:null };
}
const SH_LV = {
  easy:{ swap:false, rand:.5, burn:0, at:"Q", press:"", seven:0, mem:"" },
  medium:{ swap:true, rand:.2, burn:0, at:"Q", press:"", seven:0, mem:"" },
  hard:{ swap:true, rand:0, burn:0, at:"Q", press:"", seven:1, mem:"J" }
};
function shBotSwaps(M, s){
  const want = shSort([...M.hands[s], ...M.up[s]]).slice(-SH_K), H = M.hands[s].slice(), U = M.up[s].slice(), out = [];
  for(const c of want) if(H.includes(c)){ const u = U.find(x=> !want.includes(x)); out.push([c, u]); H[H.indexOf(c)] = u; U[U.indexOf(u)] = c; }
  return out;
}
function shBotPlay(M, s, lv){
  const L = SH_LV[lv] || SH_LV.hard, src = shSrc(M, s), top = shTop(M.trick);
  if(src==="down") return { flip:Math.floor(Math.random()*M.down[s].length) };
  const G = shGroups(shFrom(M, s)).filter(g=> shGoes(top, g[0]));
  if(!G.length) return null;
  // Past 300 plays any level sometimes plays at random, so bots left alone can't repeat one cycle of plays and pick-ups for ever (§29).
  if((L.rand && Math.random() < L.rand) || (M.plays > 300 && Math.random() < .25)) return G[Math.floor(Math.random()*G.length)];
  let plain = G.filter(g=> g[0][0]!=="2" && g[0][0]!=="T");
  const ten = G.find(g=> g[0][0]==="T");
  if(L.burn && ten && M.trick.length >= L.burn && (!plain.length || shRank(plain[0][0]) >= shRank(L.at))) return [ten[0]];
  let nx = -1;
  if(L.press || L.seven || L.mem){ const d = M.dir || 1; for(let k=1;k<=M.n && nx < 0;k++){ const u = ((s + d*k) % M.n + M.n) % M.n; if(u!==s && !M.out.includes(u)) nx = u; } }
  const ns = nx >= 0 ? shSrc(M, nx) : null;
  if(L.mem && nx >= 0 && plain.length > 1){
    let K = ns==="up" ? M.up[nx] : null;
    if(ns==="hand"){
      const kn = [], pile = [], r0 = M.dealt && (M.log || []).find(e=> e.k==="ready" && e.s===nx);
      if(r0) kn.push(...M.dealt.up[nx].filter(c=> !r0.up.includes(c)));
      const lay = cs=>{ pile.push(...cs); const r = pile[pile.length - 1][0]; let k = 0; for(let i=pile.length - 1;i >= 0 && pile[i][0]===r;i--) k++; if(r==="T" || k >= 4) pile.length = 0; };
      for(const e of M.log || []){
        if(e.k==="play"){ if(e.s===nx && e.from==="hand") for(const c of e.cs){ const i = kn.indexOf(c); if(i >= 0) kn.splice(i, 1); } lay(e.cs); }
        else if(e.k==="pick"){ if(e.s===nx) kn.push(...pile); pile.length = 0; }
        else if(e.k==="flip"){ if(e.ok) lay([e.c]); else { pile.push(e.c); if(e.s===nx) kn.push(...pile); pile.length = 0; } }
      }
      if(pile.join()===M.trick.map(e=> e.c).join() && kn.length===M.hands[nx].length) K = kn;
    }
    if(K){ const g = plain.find(x=> x[0][0]!=="8" && shRank(x[0]) <= shRank(L.mem) && !K.some(k=> shGoes(x[0], k))); if(g) return g; }
  }
  if(L.seven){
    const sv = plain.find(g=> g[0][0]==="7");
    if(sv && ns==="up" && M.up[nx].every(u=> u[0]!=="2" && u[0]!=="T" && shRank(u) > shRank(sv[0]))) return sv;
    if(sv && L.seven > 1 && plain.length > 1) plain = plain.filter(g=> g!==sv);
  }
  if(L.press && plain.length > 1){
    const mid = g=> g[0][0]==="7" || g[0][0]==="8";
    if(ns==="up" && M.up[nx].every(u=> u[0]!=="2" && u[0]!=="T")){ const g = plain.find(x=> !mid(x) && M.up[nx].every(u=> shRank(u) < shRank(x[0]))); if(g) return g; }
    if(ns==="down" && !mid(plain[plain.length - 1]) && shRank(plain[plain.length - 1][0]) >= shRank(L.press)) return plain[plain.length - 1];
  }
  if(plain.length) return plain[0];
  return [G[0][0]];
}
function shDue(M){
  if(M.status!=="play") return -1;
  if(M.phase==="swap") return M.ready.findIndex((r, s)=> !r && !!M.players[s].bot);
  return M.turn!=null && M.players[M.turn].bot ? M.turn : -1;
}
function shBotMove(M){
  const s = shDue(M), lv = M.players[s].bot.level;
  try{
    if(M.phase==="swap"){ if((SH_LV[lv] || SH_LV.hard).swap) for(const [h, u] of shBotSwaps(M, s)) shSwap(M, s, h, u); shReady(M, s); return; }
    const p = shBotPlay(M, s, lv);
    if(!p) shPick(M, s); else if(p.flip!=null) shFlip(M, s, p.flip); else shPlay(M, s, p);
  }catch(e){
    console.warn("Shithead bot move failed, playing safe:", e);
    if(M.phase==="swap"){ if(!M.ready[s]) shReady(M, s); }
    else if(M.status==="play" && M.turn===s){ if(shSrc(M, s)==="down") shFlip(M, s, 0); else if(shCan(M, s)) shPlay(M, s, [shFrom(M, s).find(c=> shGoes(shTop(M.trick), c))]); else shPick(M, s); }
  }
}
const LO_COL = "ROYGBV", LO_NEED = 3, LO_HAND = 6, LO_MK = 9;
const LO_ALL = [...LO_COL].flatMap(k=> [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n=> n + k));
const loNum = c=> +c[0];
const loTop = (cs, k)=> cs.map(loNum).sort((a, b)=> b - a).slice(0, k).reduce((a, b)=> a + b, 0);
const loOnTable = M=> new Set(M.mk.flatMap(k=> [...k.side[0], ...k.side[1]]));
function loVal(cs){
  const ns = cs.map(loNum).sort((a, b)=> a - b), t = ns.reduce((a, b)=> a + b, 0);
  const fl = cs.every(c=> c[1]===cs[0][1]), same = ns[0]===ns[ns.length - 1], run = ns.every((x, i)=> !i || x===ns[i - 1] + 1);
  return (fl && run ? 4 : same ? 3 : fl ? 2 : run ? 1 : 0)*100 + t;
}
function loBest(F, need, pool){
  const k = need - F.length;
  if(k <= 0) return loVal(F);
  if(pool.length < k) return -1;
  const fn = F.map(loNum), fc = new Set(F.map(c=> c[1])), has = new Set(pool), sumF = fn.reduce((a, b)=> a + b, 0), tri = need*(need - 1)/2;
  const fits = a=> fn.every(n=> n >= a && n < a + need);
  let best = -1;
  if(fc.size <= 1) for(const col of LO_COL){
    if(fc.size && !fc.has(col)) continue;
    for(let a=10 - need;a>=1;a--){
      if(!fits(a)) continue;
      let ok = true;
      for(let n=a;n<a + need;n++) if(!fn.includes(n) && !has.has(n + col)) ok = false;
      if(ok){ best = Math.max(best, 400 + need*a + tri); break; }
    }
  }
  if(best >= 0) return best;
  if(new Set(fn).size <= 1) for(let n=9;n>=1;n--){
    if(fn.length && fn[0]!==n) continue;
    if(pool.filter(c=> loNum(c)===n).length >= k) return 300 + need*n;
  }
  if(fc.size <= 1) for(const col of LO_COL){
    if(fc.size && !fc.has(col)) continue;
    const p = pool.filter(c=> c[1]===col);
    if(p.length >= k) best = Math.max(best, 200 + sumF + loTop(p, k));
  }
  if(best >= 0) return best;
  if(new Set(fn).size===fn.length) for(let a=10 - need;a>=1;a--){
    if(!fits(a)) continue;
    let ok = true;
    for(let n=a;n<a + need;n++) if(!fn.includes(n) && !pool.some(c=> loNum(c)===n)) ok = false;
    if(ok) return 100 + need*a + tri;
  }
  return sumF + loTop(pool, k);
}
function loPool(M){ const on = loOnTable(M); return LO_ALL.filter(c=> !on.has(c)); }
function loCanClaim(M, m, s){
  const k = M.mk[m], mine = k.side[s], his = k.side[1 - s];
  if(k.owner!=null || mine.length < LO_NEED) return false;
  const v = loVal(mine);
  if(his.length >= LO_NEED){ const w = loVal(his); return v > w || (v===w && k.at[s] < k.at[1 - s]); }
  return loBest(his, LO_NEED, loPool(M)) <= v;
}
function loWon(M, s){
  const own = M.mk.map(k=> k.owner===s);
  if(own.some((x, m)=> x && own[m + 1] && own[m + 2])) return "three";
  return own.filter(Boolean).length >= 5 ? "five" : null;
}
function loEnd(M, w, how){
  const held = [0, 1].map(s=> M.mk.filter(k=> k.owner===s).length), pts = held.map((h, s)=> s===w ? 5 : h);
  Object.assign(M, { winner:w, how });
  M.results.push({ winner:w, how, held, pts });
  const H = (M.hist || []).at(-1); if(H) H.claimed = M.claimed.slice();
  M.scores = M.scores.map((x, s)=> x + pts[s]);
  if(M.results.length >= M.rounds) M.status = "done";
}
function loClaims(M, s){
  M.mk.forEach((k, m)=>{ if(loCanClaim(M, m, s)){ k.owner = s; M.claimed.push({ m, s, at:M.moveNo }); } });
  const how = loWon(M, s);
  if(how) loEnd(M, s, how);
}
const loCanPlay = (M, s)=> M.hands[s].length > 0 && M.mk.some(k=> k.owner==null && k.side[s].length < LO_NEED);
function loMoves(M, s){ const out = []; for(const c of M.hands[s]) M.mk.forEach((k, m)=>{ if(k.owner==null && k.side[s].length < LO_NEED) out.push({ c, m }); }); return out; }
function loNew(players, o){
  const M = { lo:true, players, expert:!!o.expert, rounds:o.rounds || 1, round:0, scores:[0, 0], results:[], hist:[], first:Math.floor(Math.random()*2), status:"play", timer:null, version:0 };
  loDeal(M);
  return M;
}
function loDeal(M){
  const d = bShuffle(LO_ALL.slice());
  (M.hist ||= []).push({ deal:d.slice(), log:[] });
  Object.assign(M, { deck:d, hands:[d.splice(0, LO_HAND), d.splice(0, LO_HAND)], mk:Array.from({length:LO_MK}, ()=> ({ side:[[], []], at:[null, null], owner:null })),
    turn:(M.first + M.round) % 2, moveNo:0, winner:null, how:null, last:null, pass:null, claimed:[], at:Date.now() });
}
function loPlay(M, s, c, m){
  if(M.status!=="play" || M.winner!=null || M.turn!==s) throw new Error("Not your turn.");
  const h = M.hands[s], i = h.indexOf(c), k = M.mk[m];
  if(i < 0) throw new Error("That card isn't in your hand.");
  if(!k || k.owner!=null) throw new Error("That marker has been claimed.");
  if(k.side[s].length >= LO_NEED) throw new Error(`Your side of marker ${m + 1} is full.`);
  h.splice(i, 1);
  const H = (M.hist || []).at(-1); if(H) H.log.push({ s, c, m, t:gmT(M) });
  k.side[s].push(c);
  if(k.side[s].length===LO_NEED) k.at[s] = M.moveNo;
  Object.assign(M, { moveNo:M.moveNo + 1, last:{ s, c, m }, pass:null });
  if(!M.expert) loClaims(M, s);
  if(M.winner==null){ if(M.deck.length) h.push(M.deck.pop()); loNext(M); }
  M.version++;
}
function loNext(M){
  for(let g=0;g<2;g++){
    const t = M.turn = 1 - M.turn;
    if(M.expert) loClaims(M, t);
    if(M.winner!=null || loCanPlay(M, t)) return;
    if(!M.expert) loClaims(M, t);
    if(M.winner!=null) return;
    M.pass = t;
  }
  const held = [0, 1].map(s=> M.mk.filter(k=> k.owner===s).length);
  loEnd(M, held[0]===held[1] ? -1 : held[0] > held[1] ? 0 : 1, "stall");
}
function loNextRound(M){ if(M.status!=="play" || M.winner==null) return; M.round++; loDeal(M); M.version++; }
function loAtLeast(n, q, r){
  if(r <= 0) return 1;
  if(r > n) return 0;
  let p = 0, c = 1;
  for(let i=0;i<=n;i++){ if(i >= r) p += c*q**i*(1 - q)**(n - i); c = c*(n - i)/(i + 1); }
  return p;
}
function loEst(F, need, sure, maybe, q){
  const k = need - F.length;
  if(k <= 0) return loVal(F);
  const fn = F.map(loNum), fc = new Set(F.map(c=> c[1])), sumF = fn.reduce((a, b)=> a + b, 0), S = new Set(sure), U = new Set(maybe), tri = need*(need - 1)/2, opts = [];
  const fits = a=> fn.every(n=> n >= a && n < a + need), num = (cs, n)=> cs.filter(c=> loNum(c)===n).length;
  if(fc.size <= 1) for(const col of LO_COL){
    if(fc.size && !fc.has(col)) continue;
    for(let a=1;a<=10 - need;a++){
      if(!fits(a)) continue;
      let p = 1;
      for(let n=a;n<a + need;n++) if(!fn.includes(n)) p *= S.has(n + col) ? 1 : U.has(n + col) ? q : 0;
      if(p) opts.push([400 + need*a + tri, p]);
    }
    const s = sure.filter(c=> c[1]===col), u = maybe.filter(c=> c[1]===col), pf = loAtLeast(u.length, q, k - s.length);
    if(pf) opts.push([200 + sumF + loTop([...s, ...u], k), pf]);
  }
  if(new Set(fn).size <= 1) for(let n=1;n<=9;n++){
    if(fn.length && fn[0]!==n) continue;
    const p = loAtLeast(num(maybe, n), q, k - num(sure, n));
    if(p) opts.push([300 + need*n, p]);
  }
  if(new Set(fn).size===fn.length) for(let a=1;a<=10 - need;a++){
    if(!fits(a)) continue;
    let p = 1;
    for(let n=a;n<a + need;n++) if(!fn.includes(n)) p *= num(sure, n) ? 1 : 1 - (1 - q)**num(maybe, n);
    if(p) opts.push([100 + need*a + tri, p]);
  }
  const base = sumF + loTop(sure, k) + Math.max(0, k - sure.length)*(q && maybe.length ? 5 : 0);
  opts.sort((x, y)=> y[0] - x[0]);
  let e = 0, rest = 1;
  for(const [v, p] of opts){ e += rest*p*v; rest *= 1 - p; }
  return e + rest*base;
}
function loOdds(mine, his, first, hand, unseen, qMe, qOp, scale = 30){
  const N = LO_NEED;
  if(mine.length===N && his.length===N){ const a = loVal(mine), b = loVal(his); return a > b || (a===b && first) ? 1 : 0; }
  if(mine.length===N && loBest(his, N, unseen) <= loVal(mine)) return 1;
  if(his.length===N && loBest(mine, N, [...hand, ...unseen]) <= loVal(his)) return 0;
  const d = loEst(mine, N, hand, unseen, qMe) - loEst(his, N, [], unseen, qOp);
  return 1 / (1 + Math.exp(-d / scale));
}
function loWinsWith(M, s, c, m){
  const k = M.mk[m], at = k.at[s];
  k.side[s].push(c);
  if(k.side[s].length===LO_NEED) k.at[s] = M.moveNo;
  const own = M.mk.map((x, j)=> x.owner===s || (x.owner==null && loCanClaim(M, j, s)));
  k.side[s].pop(); k.at[s] = at;
  return own.filter(Boolean).length >= 5 || own.some((x, j)=> x && own[j + 1] && own[j + 2]);
}
const LO_LV = {
  easy:{ noise:.6, rand:0, scale:300, bonus:50, nb:.5, reply:0, rs:6, tie:0, eps:0, hold:0 },
  medium:{ noise:0, rand:0, scale:300, bonus:50, nb:.5, reply:0, rs:6, tie:0, eps:0, hold:0 },
  hard:{ noise:.15, rand:0, scale:300, bonus:50, nb:.5, reply:0, rs:6, tie:0, eps:0, hold:0 }
};
function loBotPick(M, s, L = LO_LV.hard){
  const hand = M.hands[s], seen = loOnTable(M);
  hand.forEach(c=> seen.add(c));
  const unseen = LO_ALL.filter(c=> !seen.has(c)), u = Math.max(1, unseen.length), dl = M.deck.length;
  const qMe = Math.min(1, dl/2/u), qOp = Math.min(1, (M.hands[1 - s].length + dl/2)/u);
  const open = M.mk.map((k, m)=> k.owner==null ? m : -1).filter(m=> m >= 0);
  const w = M.mk.map((k, m)=> 1 + L.nb*[m - 1, m + 1].filter(j=> M.mk[j] && M.mk[j].owner!=null).length);
  const odds = (m, h, after)=>{ const k = M.mk[m]; return loOdds(after || k.side[s], k.side[1 - s], k.at[s]!=null && k.at[1 - s]!=null && k.at[s] < k.at[1 - s], h, unseen, qMe, qOp, L.scale); };
  const opts = [];
  for(const c of hand){
    const h = hand.filter(x=> x!==c), base = open.map(m=> odds(m, h)), sum = base.reduce((a, p, i)=> a + w[open[i]]*p, 0);
    open.forEach((m, i)=>{
      const k = M.mk[m];
      if(k.side[s].length >= LO_NEED) return;
      opts.push({ c, m, v:sum - w[m]*base[i] + w[m]*odds(m, h, [...k.side[s], c]) + (loWinsWith(M, s, c, m) ? L.bonus : 0) - (L.hold ? L.hold*h.filter(x=> loNum(x)===loNum(c) || (x[1]===c[1] && Math.abs(loNum(x) - loNum(c))===1)).length : 0) });
    });
  }
  const oh = M.hands[1 - s].length;
  if(!L.reply || opts.length < 2 || !oh) return opts;
  const S = Array.from({length:L.rs}, ()=> bShuffle(unseen.slice()).slice(0, oh)), top = opts.slice().sort((a, b)=> b.v - a.v).slice(0, L.reply);
  for(const o of top){
    const k = M.mk[o.m], h = hand.filter(x=> x!==o.c);
    k.side[s].push(o.c);
    const room = open.filter(m=> M.mk[m].side[1 - s].length < LO_NEED), before = room.map(m=> odds(m, h));
    let hurt = 0;
    for(const H of S){
      let worst = 0;
      room.forEach((m, j)=>{ const km = M.mk[m]; for(const y of H){ km.side[1 - s].push(y); const d = w[m]*(before[j] - odds(m, h)); km.side[1 - s].pop(); if(d > worst) worst = d; } });
      hurt += worst;
    }
    k.side[s].pop();
    o.v -= hurt / S.length;
  }
  return top;
}
function loBotMove(M){
  const s = M.turn, L = LO_LV[M.players[s].bot.level] || LO_LV.hard;
  let opts = [];
  try{ opts = loBotPick(M, s, L); }catch(e){ console.warn("Last Orders bot failed, playing safe:", e); }
  if(!opts.length) opts = loMoves(M, s).map(o=> ({ ...o, v:0 }));
  if(!opts.length) return;
  opts.forEach(o=>{ o.r = o.v + L.noise*Math.random(); });
  const rn = L.rand && Math.random() < L.rand;
  let b = rn ? opts[Math.floor(Math.random()*opts.length)] : opts.reduce((a, o)=> o.r > a.r ? o : a);
  if(!rn && L.tie){ const near = opts.filter(o=> o.r >= b.r - L.eps), key = o=> L.tie===1 ? -loNum(o.c) : M.mk[o.m].side[s].length; b = near.reduce((a, o)=> key(o) > key(a) ? o : a); }
  loPlay(M, s, b.c, b.m);
}
function loAct(M, fn, a, s = 0){
  if(fn==="lo_play") loPlay(M, s, a.p_card, +a.p_m);
  else if(fn==="lo_next"){ M.nextAt = null; loNextRound(M); }
  else throw new Error("Not in Last Orders.");
}
function loView(M, me = 0){
  const two = a=> [a[me], a[1 - me]], x = s=> s==null || s < 0 ? s : s ^ me;
  return { lo:true, code:"Last Orders", status:M.status, version:M.version, me:0, meName:M.players[me].name,
    players:two(M.players).map((p, i)=> ({ name:p.name, seat:i ? 1 - me : me, drink:p.drink || null, bot:p.bot ? p.bot.level : null })),
    expert:M.expert, rounds:M.rounds, round:M.round, scores:two(M.scores), first:x(M.first),
    results:M.results.map(r=> ({ ...r, winner:x(r.winner), held:two(r.held), pts:two(r.pts) })),
    hands:[M.hands[me].slice(), []], deck:Array(M.deck.length).fill(0),
    mk:M.mk.map(k=> ({ side:two(k.side).map(sd=> sd.slice()), at:two(k.at), owner:x(k.owner) })),
    turn:x(M.turn), moveNo:M.moveNo, winner:x(M.winner), how:M.how, last:M.last ? { ...M.last, s:x(M.last.s) } : null, pass:x(M.pass),
    claimed:M.claimed.map(c=> ({ ...c, s:x(c.s) })), nextAt:M.nextAt || null };
}
const EU_RANKS = "9TJQKA";
const EU_SAME = { C:"S", S:"C", H:"D", D:"H" };
const EU_LV = { easy:{ bid:10, play:12, rand:.25, ms:0, bar:.2 }, medium:{ bid:30, play:40, rand:0, ms:0, bar:.2 }, hard:{ bid:240, play:360, rand:0, ms:400, bar:.2, same:1 } };
function euSuit(c, tr){ return tr && c[0]==="J" && c[1]===EU_SAME[tr] ? tr : c[1]; }
function euPow(c, tr, led){
  const r = EU_RANKS.indexOf(c[0]);
  if(tr){ if(c==="J" + tr) return 200; if(c==="J" + EU_SAME[tr]) return 199; if(c[1]===tr) return 100 + r; }
  return euSuit(c, tr)===led ? 10 + r : r - 10;
}
function euTop(trick, tr){
  if(!trick || !trick.length) return null;
  const led = euSuit(trick[0].c, tr);
  return trick.reduce((w, e)=> euPow(e.c, tr, led) > euPow(w.c, tr, led) ? e : w);
}
function euLegal(h, trick, tr){
  if(!trick.length) return h.slice();
  const led = euSuit(trick[0].c, tr), f = h.filter(x=> euSuit(x, tr)===led);
  return f.length ? f : h.slice();
}
function euDeck(){
  const d = [];
  for(const r of EU_RANKS) for(const s of "CDHS") d.push(r + s);
  const rnd = new Uint32Array(d.length); crypto.getRandomValues(rnd);
  for(let i=d.length-1;i>0;i--){ const j = rnd[i] % (i+1); [d[i],d[j]] = [d[j],d[i]]; }
  return d;
}
const euPts = (tk, maker, alone)=>{ const m = maker % 2, p = [0, 0]; if(tk[m] >= 3) p[m] = tk[m]===5 ? (alone ? 4 : 2) : 1; else p[1 - m] = 2; return p; };
function euNew(players, o){
  o = o || {};
  const M = { eu:true, n:4, players, o:{ goal:o.goal===5 ? 5 : 10 }, startDealer:Math.floor(Math.random()*4), dealNo:0, roundIdx:0, rounds:[], scores:[0, 0],
    status:"play", version:1, phase:"bid1", turn:null, trick:[], trickNo:0, lastTrick:null, cur:null, timer:null, moving:null, kicked:null };
  euDeal(M);
  return M;
}
function euDeal(M){
  const dealer = (M.startDealer + M.dealNo) % 4, d = euDeck(), hands = [[], [], [], []];
  for(let i=0;i<20;i++) hands[(dealer + 1 + i) % 4].push(d[i]);
  M.cur = { dealerIndex:dealer, deck:d, hands, dealt:hands.map(h=> h.slice()), up:d[20], kitty:d.slice(20), bids:[], round:1, maker:null, trumps:null, alone:false, out:null, disc:null,
    tricks:[0, 0], plays:[], lead:null, t0:Date.now() };
  Object.assign(M, { phase:"bid1", turn:(dealer + 1) % 4, trick:[], trickNo:0 });
}
const euNext = (M, s)=>{ let t = (s + 1) % 4; if(t===M.cur.out) t = (t + 1) % 4; return t; };
function euGo(M){
  const c = M.cur;
  c.lead = euNext(M, c.dealerIndex);
  Object.assign(M, { phase:"play", turn:c.lead, at:Date.now() });
}
function euBid(M, s, k, suit, alone){
  if(M.status!=="play" || (M.phase!=="bid1" && M.phase!=="bid2") || M.turn!==s) throw new Error("Not your call.");
  const c = M.cur, d = c.dealerIndex, up = c.up[1];
  if(k==="pass"){
    if(M.phase==="bid2" && s===d) throw new Error("The dealer must name trumps.");
    c.bids.push({ s, k, t:gmT(M) });
    if(s!==d) M.turn = (s + 1) % 4;
    else { c.round = 2; Object.assign(M, { phase:"bid2", turn:(d + 1) % 4 }); }
    M.version++;
    return;
  }
  const t = k==="order" ? up : suit;
  if(k==="order" ? M.phase!=="bid1" : k!=="call" || M.phase!=="bid2" || typeof t!=="string" || t.length!==1 || !"CDHS".includes(t) || t===up)
    throw new Error(M.phase==="bid1" ? "Order it up or pass." : "Name a suit other than the turned-down one, or pass.");
  c.bids.push({ s, k, suit:t, alone:!!alone, t:gmT(M) });
  Object.assign(c, { maker:s, trumps:t, alone:!!alone, out:alone ? (s + 2) % 4 : null });
  if(k==="order" && c.out!==d){ c.hands[d].push(c.up); Object.assign(M, { phase:"discard", turn:d }); }
  else euGo(M);
  M.version++;
}
function euDiscard(M, s, card){
  if(M.status!=="play" || M.phase!=="discard" || M.turn!==s) throw new Error("Not your discard.");
  const c = M.cur, h = c.hands[s], i = h.indexOf(card);
  if(i < 0) throw new Error("That card isn't in your hand.");
  h.splice(i, 1);
  c.disc = card; c.discT = gmT(M);
  euGo(M);
  M.version++;
}
function euPlay(M, s, card){
  if(M.status!=="play" || M.phase!=="play" || M.turn!==s) throw new Error("Not your turn.");
  const c = M.cur, h = c.hands[s], i = h.indexOf(card);
  if(i < 0) throw new Error("That card isn't in your hand.");
  if(!euLegal(h, M.trick, c.trumps).includes(card)) throw new Error("Follow suit.");
  h.splice(i, 1);
  M.trick.push({ s, c:card, t:gmT(M) });
  if(M.trick.length===(c.out==null ? 4 : 3)){
    const w = euTop(M.trick, c.trumps).s;
    c.tricks[w % 2]++;
    c.plays.push({ lead:M.trick[0].s, win:w, cards:M.trick });
    M.lastTrick = { r:M.roundIdx, no:M.trickNo, win:w, cards:M.trick };
    M.trick = []; M.trickNo++; M.turn = w;
    if(M.trickNo===5) euEnd(M);
  } else M.turn = euNext(M, s);
  M.version++;
}
function euEnd(M){
  const c = M.cur, pts = euPts(c.tricks, c.maker, c.alone);
  M.scores = M.scores.map((x, t)=> x + pts[t]);
  M.rounds.push({ dealerIndex:c.dealerIndex, up:c.up, round:c.round, maker:c.maker, trumps:c.trumps, alone:c.alone, out:c.out, disc:c.disc, tricks:c.tricks.slice(), pts, bids:c.bids, dealt:c.dealt, plays:c.plays });
  M.roundIdx++; M.dealNo++;
  if(Math.max(...M.scores) >= M.o.goal){ M.status = "done"; M.phase = null; M.turn = null; }
  else euDeal(M);
}
function euAct(M, fn, a, s = 0){
  a = a || {};
  if(fn==="eu_bid") euBid(M, s, a.p_bid, a.p_suit, a.p_alone===true);
  else if(fn==="eu_discard") euDiscard(M, s, a.p_card);
  else if(fn==="cw_ol_play") euPlay(M, s, a.p_card);
  else throw new Error("Not in Euchre.");
}
function euView(M, me = 0){
  const c = M.cur, play = M.phase==="play", live = M.status==="play";
  return { eu:true, code:"Euchre", status:M.status, public:false, maxSeats:4, settings:{}, version:M.version, now:Date.now(), deadline:null,
    players:M.players.map((p, i)=> ({ name:p.name, seat:i, host:i===me, drink:p.drink || null, bot:p.bot ? p.bot.level : null, away:false, timeouts:0, live:true, count:c.hands[i].length })),
    me, meName:M.players[me].name, isHost:true, hand:c.hands[me].slice(), roundIdx:M.roundIdx, dealNo:M.dealNo, startDealer:M.startDealer, goal:M.o.goal,
    rounds:M.rounds.map(({ plays, dealt, bids, ...r })=> r), scores:M.scores.slice(), cards:5, dealer:c.dealerIndex, up:c.up, round:c.round,
    bids:c.bids.map(({ t, ...b })=> b), maker:c.maker, suit:c.trumps, trumps:play ? c.trumps : null, alone:c.alone, out:c.out, lead:c.lead,
    phase:M.phase, turn:live ? M.turn : null, trick:M.trick.slice(), trickNo:M.trickNo, lastTrick:M.lastTrick, tricks:c.tricks.slice(),
    legal:live && play && M.turn===me ? euLegal(c.hands[me], M.trick, c.trumps) : [], disc:me===c.dealerIndex ? c.disc : null, gameId:null };
}
function euSee(M, s){
  const c = M.cur, tr = c.trumps, played = new Set(), voids = [0, 1, 2, 3].map(()=> new Set()), fixed = [[], [], [], []];
  for(const tk of [...c.plays.map(p=> p.cards), M.trick]){
    if(!tk.length) continue;
    const L = euSuit(tk[0].c, tr);
    for(const e of tk){ played.add(e.c); if(euSuit(e.c, tr)!==L) voids[e.s].add(L); }
  }
  const gone = new Set(played);
  if(c.round===2 || c.out===c.dealerIndex) gone.add(c.up);
  else if(s!==c.dealerIndex && !played.has(c.up)) fixed[c.dealerIndex].push(c.up);
  if(s===c.dealerIndex && c.disc) gone.add(c.disc);
  return { gone, voids, fixed };
}
function euSample(M, s, see){
  const c = M.cur, tr = c.trumps, mine = new Set(c.hands[s]), fx = new Set(see.fixed.flat()), pool = [];
  for(const r of EU_RANKS) for(const q of "CDHS"){ const x = r + q; if(!mine.has(x) && !see.gone.has(x) && !fx.has(x)) pool.push(x); }
  const need = c.hands.map((h, t)=> t===s || t===c.out ? 0 : h.length - see.fixed[t].length);
  for(let tries=0; tries<40; tries++){
    const H = c.hands.map((h, t)=> t===s ? h.slice() : see.fixed[t].slice()), left = need.slice();
    let spare = pool.length - left.reduce((a, b)=> a + b, 0), ok = spare >= 0;
    for(const x of ok ? bShuffle(pool.slice()) : []){
      const v = tries < 30 ? euSuit(x, tr) : null;
      let tot = spare;
      for(let t=0;t<4;t++) if(left[t] && !(v && see.voids[t].has(v))) tot += left[t];
      if(!tot){ ok = false; break; }
      let r = Math.random()*tot;
      if(r < spare){ spare--; continue; }
      r -= spare;
      for(let t=0;t<4;t++){
        if(!left[t] || (v && see.voids[t].has(v))) continue;
        r -= left[t];
        if(r < 0){ H[t].push(x); left[t]--; break; }
      }
    }
    if(ok && left.every(x=> !x)) return H;
  }
  return null;
}
function euRoll(H, trick, turn, tr, tk0, out, smart){
  const tk = tk0.slice(), need = out==null ? 4 : 3;
  let t = trick.slice();
  for(;;){
    if(t.length===need){ const w = euTop(t, tr).s; tk[w % 2]++; t = []; turn = w; }
    if(tk[0] + tk[1]===5) return tk;
    const L = euLegal(H[turn], t, tr);
    let x;
    if(!smart || L.length===1) x = L[Math.floor(Math.random()*L.length)];
    else if(!t.length) x = L.reduce((a, y)=> euPow(y, tr, euSuit(y, tr)) > euPow(a, tr, euSuit(a, tr)) ? y : a);
    else {
      const led = euSuit(t[0].c, tr), top = euTop(t, tr), pw = y=> euPow(y, tr, led), low = L.reduce((a, y)=> pw(y) < pw(a) ? y : a), win = L.filter(y=> pw(y) > pw(top.c));
      x = top.s % 2===turn % 2 || !win.length ? low : win.reduce((a, y)=> pw(y) < pw(a) ? y : a);
    }
    H[turn].splice(H[turn].indexOf(x), 1); t.push({ s:turn, c:x });
    let nx = (turn + 1) % 4; if(nx===out) nx = (nx + 1) % 4;
    turn = nx;
  }
}
function euBury(h, tr){
  const n = q=> h.filter(x=> euSuit(x, tr)===q).length, off = h.filter(x=> euSuit(x, tr)!==tr), side = off.filter(x=> x[0]!=="A"), pool = side.length ? side : off.length ? off : h;
  return pool.reduce((a, x)=> (n(euSuit(x, tr)) - n(euSuit(a, tr)) || euPow(x, tr, euSuit(x, tr)) - euPow(a, tr, euSuit(a, tr))) < 0 ? x : a);
}
const euU = (M, p, me, L)=> L.sc && M.scores[me] + p[me] >= M.o.goal ? L.sc : L.sc && M.scores[1 - me] + p[1 - me] >= M.o.goal ? -L.sc : p[me] - p[1 - me];
function euBidSim(M, s, t, alone, order, L, D){
  const c = M.cur, d = c.dealerIndex, mine = new Set(c.hands[s]), out = alone ? (s + 2) % 4 : null, me = s % 2, pool = [], t0 = Date.now();
  for(const r of EU_RANKS) for(const q of "CDHS"){ const x = r + q; if(!mine.has(x) && x!==c.up) pool.push(x); }
  let sum = 0, k = 0;
  for(; k<L.bid; k++){
    if(L.ms && k >= 8 && Date.now() - t0 > L.ms / 4) break;
    const P = D ? D[k].slice() : bShuffle(pool.slice()), H = [0, 1, 2, 3].map(x=> x===s ? c.hands[s].slice() : P.splice(0, 5));
    if(order && out!==d){ H[d].push(c.up); H[d].splice(H[d].indexOf(euBury(H[d], t)), 1); }
    let lead = (d + 1) % 4; if(lead===out) lead = (lead + 1) % 4;
    const p = euPts(euRoll(H, [], lead, t, [0, 0], out, true), s, alone);
    sum += euU(M, p, me, L);
  }
  return k ? sum / k : 0;
}
function euBotBid(M, s, lv){
  const c = M.cur, L = EU_LV[lv] || EU_LV.medium, up = c.up[1], stuck = M.phase==="bid2" && s===c.dealerIndex;
  const opts = M.phase==="bid1" ? [[up, false], [up, true]] : "CDHS".split("").filter(t=> t!==up).flatMap(t=> [[t, false], [t, true]]);
  let D = null;
  if(L.same){
    const mine = new Set(c.hands[s]), pool = [];
    for(const r of EU_RANKS) for(const q of "CDHS"){ const x = r + q; if(!mine.has(x) && x!==c.up) pool.push(x); }
    D = Array.from({ length:L.bid }, ()=> bShuffle(pool.slice()));
  }
  let best = opts[0], bv = -Infinity;
  for(const [t, al] of opts){
    const v = euBidSim(M, s, t, al, M.phase==="bid1", L, D) + (L.rand ? (Math.random() - .5) * L.rand * 4 : 0);
    if(v > bv){ bv = v; best = [t, al]; }
  }
  if(bv < (L.bar ?? .2) && !stuck) return { k:"pass" };
  return M.phase==="bid1" ? { k:"order", alone:best[1] } : { k:"call", suit:best[0], alone:best[1] };
}
function euBotDisc(M, s, lv){
  const c = M.cur, L = EU_LV[lv] || EU_LV.medium, h = c.hands[s], me = s % 2, mine = new Set(h), pool = [];
  if(L.rand && Math.random() < L.rand) return euBury(h, c.trumps);
  for(const r of EU_RANKS) for(const q of "CDHS"){ const x = r + q; if(!mine.has(x)) pool.push(x); }
  const sum = h.map(()=> 0), n = Math.max(4, Math.round(L.bid / 2));
  let lead = (c.dealerIndex + 1) % 4; if(lead===c.out) lead = (lead + 1) % 4;
  for(let k=0;k<n;k++){
    const P = bShuffle(pool.slice()), D = [0, 1, 2, 3].map(t=> t===s ? null : P.splice(0, 5));
    h.forEach((x, i)=>{
      const H = D.map((y, t)=> t===s ? h.filter(z=> z!==x) : y.slice()), p = euPts(euRoll(H, [], lead, c.trumps, [0, 0], c.out, true), c.maker, c.alone);
      sum[i] += euU(M, p, me, L);
    });
  }
  let b = 0; sum.forEach((x, i)=>{ if(x > sum[b]) b = i; });
  return h[b];
}
function euBotPlay(M, s, lv){
  const c = M.cur, L = EU_LV[lv] || EU_LV.medium, legal = euLegal(c.hands[s], M.trick, c.trumps), t0 = Date.now();
  if(legal.length===1) return legal[0];
  if(L.rand && Math.random() < L.rand) return legal[Math.floor(Math.random()*legal.length)];
  const see = euSee(M, s), sum = legal.map(()=> 0), me = s % 2;
  let nx = (s + 1) % 4; if(nx===c.out) nx = (nx + 1) % 4;
  for(let k=0;k<L.play;k++){
    if(L.ms && k >= 8 && Date.now() - t0 > L.ms) break;
    const D = euSample(M, s, see);
    if(!D) break;
    legal.forEach((x, i)=>{
      const H = D.map(a=> a.slice()); H[s].splice(H[s].indexOf(x), 1);
      const p = euPts(euRoll(H, [...M.trick, { s, c:x }], nx, c.trumps, c.tricks, c.out, true), c.maker, c.alone);
      sum[i] += euU(M, p, me, L);
    });
  }
  let b = 0; sum.forEach((x, i)=>{ if(x > sum[b]) b = i; });
  return legal[b];
}
function euAuto(M, s){
  const c = M.cur;
  if(M.phase==="discard") euDiscard(M, s, euBury(c.hands[s], c.trumps));
  else if(M.phase==="play") euPlay(M, s, euLegal(c.hands[s], M.trick, c.trumps)[0]);
  else if(M.phase==="bid2" && s===c.dealerIndex) euBid(M, s, "call", "CDHS".split("").find(t=> t!==c.up[1]), false);
  else euBid(M, s, "pass");
}
function euBotMove(M){
  const s = M.turn, lv = M.players[s].bot.level;
  try{
    if(M.phase==="discard") euDiscard(M, s, euBotDisc(M, s, lv));
    else if(M.phase==="play") euPlay(M, s, euBotPlay(M, s, lv));
    else { const b = euBotBid(M, s, lv); euBid(M, s, b.k, b.suit, b.alone); }
  }catch(e){
    console.warn("Euchre bot move failed, playing safe:", e);
    if(M.status==="play" && M.turn===s) euAuto(M, s);
  }
}

const gmTot = (R, n)=> Array.from({length:n}, (_, s)=> R.reduce((a, r)=> a + r.pts[s], 0));
const gmPlaces = (tot, low)=> tot.map(x=> 1 + tot.filter(y=> low ? y < x : y > x).length);
function gmRec(tot, low, record){ const places = gmPlaces(tot, low); return { totals:tot, places, winners:places.map((p, s)=> p===1 ? s : -1).filter(s=> s >= 0), record }; }
const GAMES = {
  blackmaria:{ min:3, max:5,
    make:(P, o)=> bmNew(P), act:(M, s, fn, a)=> bmAct(M, fn, a, s), view:(M, s)=> bmView(M, s),
    due:M=> M.status!=="play" ? [] : M.phase==="pass" ? M.cur.passes.map((p, s)=> p ? -1 : s).filter(s=> s >= 0) : [M.turn],
    bot:M=> M.status!=="play" ? -1 : M.phase==="pass" ? M.cur.passes.findIndex((p, s)=> !p && !!M.players[s].bot) : M.players[M.turn].bot ? M.turn : -1,
    botMove:M=> bmBotMove(M),
    auto:(M, s)=>{ if(M.phase==="pass") bmPass(M, s, M.cur.hands[s].filter(x=> x!=="QS").slice(0, BM_K)); else if(M.phase==="moon") bmChoose(M, s, bmPick(bmTot(M), s)); else bmPlay(M, s, bmLegal(M.cur.hands[s], M.trick)[0]); },
    sim:M=> M.phase==="pass", ms:M=> M.phase==="pass" ? "swapMs" : "playMs",
    step:M=> [M.roundIdx, M.phase, M.trickNo, M.trick.length].join("."), round:M=> M.roundIdx,
    rec:M=> ({ startDealer:M.startDealer, ...gmRec(gmTot(M.rounds, M.n), true, M.rounds) }) },
  president:{ min:3, max:7,
    make:(P, o)=> pdNew(P, [3, 5, 10].includes(o.hands) ? o.hands : 5), act:(M, s, fn, a)=> pdAct(M, fn, a, s), view:(M, s)=> pdView(M, s),
    due:M=> M.status!=="play" ? [] : M.phase==="swap" ? M.cur.swaps.filter(w=> !w.auto && !w.cs).map(w=> w.from) : [M.turn],
    bot:M=> M.status!=="play" ? -1 : pdDue(M), botMove:M=> pdBotMove(M),
    auto:(M, s)=>{
      const c = M.cur;
      if(M.phase==="swap"){ const w = c.swaps.find(x=> !x.auto && !x.cs && x.from===s); if(w) pdGive(M, s, pdSort(c.hands[s]).slice(0, w.k)); }
      else if(c.pile.length) pdPass(M, s);
      else pdPlay(M, s, pdSort(c.hands[s]).slice(0, 1));
    },
    sim:M=> M.phase==="swap", ms:M=> M.phase==="swap" ? "swapMs" : "playMs",
    step:M=> [M.roundIdx, M.phase, M.trickNo, M.trick.length, M.turn].join("."), round:M=> M.roundIdx,
    rec:M=> ({ startDealer:M.startDealer, ...gmRec(gmTot(M.rounds, M.n), false, M.rounds) }) },
  shithead:{ min:2, max:5,
    make:(P, o)=> shNew(P), act:(M, s, fn, a)=> shAct(M, fn, a, s), view:(M, s)=> shView(M, s),
    due:M=> M.status!=="play" ? [] : M.phase==="swap" ? M.ready.map((r, s)=> r ? -1 : s).filter(s=> s >= 0) : [M.turn],
    bot:M=> shDue(M), botMove:M=> shBotMove(M),
    auto:(M, s)=>{
      if(M.phase==="swap") return shReady(M, s);
      if(shSrc(M, s)==="down") return shFlip(M, s, 0);
      const top = shTop(M.trick), c = shSort(shFrom(M, s)).find(x=> shGoes(top, x));
      if(c) shPlay(M, s, [c]); else shPick(M, s);
    },
    sim:M=> M.phase==="swap", ms:M=> M.phase==="swap" ? "swapMs" : "playMs",
    step:M=> [M.phase, M.trickNo, M.trick.length, M.turn, M.plays].join("."), round:M=> 0,
    rec:M=> ({ startDealer:M.dealer, totals:null, places:M.players.map((_, s)=> M.out.indexOf(s) + 1), winners:M.out.length ? [M.out[0]] : [],
      record:{ order:M.out, shithead:M.shithead, burns:M.burns, plays:M.plays, dealt:M.dealt || null, log:M.log || [] } }) },
  lastorders:{ min:2, max:2,
    make:(P, o)=> loNew(P, o), act:(M, s, fn, a)=> loAct(M, fn, a, s), view:(M, s)=> loView(M, s),
    due:M=> M.status==="play" && M.winner==null ? [M.turn] : [],
    bot:M=> M.status==="play" && M.winner==null && M.players[M.turn].bot ? M.turn : -1, botMove:M=> loBotMove(M),
    auto:(M, s)=>{ const m = loMoves(M, s)[0]; if(m) loPlay(M, s, m.c, m.m); },
    until:M=> M.status==="play" && M.winner!=null ? (M.nextAt ||= Date.now() + 9000) : null,
    timed:M=>{ M.nextAt = null; loNextRound(M); },
    sim:M=> false, ms:M=> "playMs",
    step:M=> [M.round, M.moveNo, M.winner].join("."), round:M=> M.round,
    rec:M=> ({ startDealer:M.first, ...gmRec(M.scores.slice(), false, { expert:M.expert, rounds:M.rounds, results:M.results, hist:M.hist || [] }) }) },
  euchre:{ min:4, max:4,
    make:(P, o)=> euNew(P, o), act:(M, s, fn, a)=> euAct(M, fn, a, s), view:(M, s)=> euView(M, s),
    due:M=> M.status==="play" ? [M.turn] : [],
    bot:M=> M.status==="play" && M.players[M.turn].bot ? M.turn : -1, botMove:M=> euBotMove(M),
    auto:(M, s)=> euAuto(M, s),
    sim:M=> false, ms:M=> "playMs",
    step:M=> [M.dealNo, M.phase, M.trickNo, M.trick.length, M.turn].join("."), round:M=> M.roundIdx,
    rec:M=> ({ startDealer:M.startDealer, ...gmRec(M.players.map((_, s)=> M.scores[s % 2]), false, { goal:M.o.goal, sides:[[0, 2], [1, 3]], hands:M.rounds }) }) },
};
return { GAMES, BV:"1a14083e" };
})();
// <<< games engine

async function rpc(fn, args){
  const h = { "Content-Type":"application/json", apikey:SB_KEY };
  if(SB_KEY.startsWith("eyJ")) h.Authorization = "Bearer " + SB_KEY;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method:"POST", headers:h, body:JSON.stringify(args) });
  const t = await r.text();
  if(!r.ok){ let m = t || ("HTTP " + r.status); try{ m = JSON.parse(t).message || m; }catch(_){} throw new Error(m); }
  return t ? JSON.parse(t) : null;
}
const reply = (o, status = 200)=> new Response(JSON.stringify(o), { status, headers:{ ...CORS, "Content-Type":"application/json" } });
// One bot move per table version per instance (§30), as cw-bot: a repeat kick within 8s answers idle.
const SEEN = new Map();
function once(code, v){
  const now = Date.now(), s = SEEN.get(code);
  if(s && s.v===v && now - s.at < 8000) return false;
  if(SEEN.size > 500) for(const [k, x] of SEEN) if(now - x.at >= 8000) SEEN.delete(k);
  SEEN.set(code, { v, at:now });
  return true;
}
const shuffle = a=>{ const r = new Uint32Array(a.length); crypto.getRandomValues(r); for(let i=a.length-1;i>0;i--){ const j = r[i] % (i+1); [a[i],a[j]] = [a[j],a[i]]; } return a; };

function pack(G, L, M){
  const n = M.players.length, b = G.bot(M), until = G.until ? G.until(M) : null;
  return { m:M, v:Array.from({length:n}, (_, s)=> G.view(M, s)), due:G.due(M), bot:M.status==="play" && b >= 0 ? b : null, step:G.step(M),
    ms:+((L.settings || {})[G.ms(M)] || 30000), until, rec:{ v:1, bv:GM.BV, ...G.rec(M) }, round:G.round(M) };
}
const save = (L, M, G, x)=> rpc("cw_gm__save", { p_id:L.id, p_version:L.version, p_cur:pack(G, L, M), p_order:x.order || null, p_timed:x.timed || [],
  p_actor:x.actor ?? null, p_evs:x.evs || [], p_sid:x.sid ?? null });

// Load, act, save; a stale version comes back null and the whole step runs again from a fresh load.
async function run(code, token, f){
  for(let i=0;i<4;i++){
    const L = await rpc("cw_gm__load", { p_code:code, p_token:token });
    const G = GM.GAMES[L.game];
    if(!G) throw new Error("That table plays another game");
    const out = await f(L, G);
    if(out) return out;
  }
  throw new Error("The table is busy: try again.");
}

Deno.serve(async req=>{
  if(req.method==="OPTIONS") return new Response("ok", { headers:{ ...CORS, "Access-Control-Allow-Headers":req.headers.get("Access-Control-Request-Headers") || CORS["Access-Control-Allow-Headers"] } });
  let b = {};
  try{ b = await req.json(); }catch(_){}
  const code = String(b.code || "").trim().slice(0, 8), token = typeof b.token==="string" && b.token ? b.token.slice(0, 64) : null, op = b.op;
  if(!GM) return reply({ error:"The game server isn't set up yet." }, 500);
  if(!code) return reply({ ok:true });
  try{
    if(op==="start") return reply(await run(code, token, async (L, G)=>{
      if(!token || !L.sid) throw new Error("Not your seat");
      if(!L.host) throw new Error("Only the host can deal");
      if(L.status!=="lobby") throw new Error("That game has already started");
      const S = L.seats.filter(x=> !x.left);
      if(S.length < G.min || S.length > G.max) throw new Error(`${S.length} seated: this game needs ${G.min===G.max ? G.min : G.min + " to " + G.max}.`);
      const order = shuffle(S.slice());
      const M = G.make(order.map(x=> ({ name:x.name, drink:x.drink || null, bot:x.bot ? { level:x.bot.level || "medium", persona:x.bot.persona || null } : null })), (L.settings || {}).o || {});
      return await save(L, M, G, { order:order.map(x=> x.id), actor:L.sid, sid:L.sid });
    }));
    if(op==="move") return reply(await run(code, token, async (L, G)=>{
      if(!token || !L.sid) throw new Error("Not your seat");
      if(L.status!=="play") throw new Error("That game isn't in play");
      if(L.paused) throw new Error("The game is paused");
      const M = L.cur.m, fn = String(b.fn || ""), a = b.a && typeof b.a==="object" ? b.a : {};
      G.act(M, L.seat, fn, a);
      return await save(L, M, G, { actor:L.sid, sid:L.sid, evs:[{ seat:L.seat, kind:"move", data:{ fn, a } }] });
    }));
    if(op==="kick") return reply(await run(code, null, async (L, G)=>{
      if(L.status!=="play" || L.paused || !L.cur || !L.cur.m) return { idle:true };
      const M = L.cur.m, timed = [], evs = [];
      if(M.status==="play" && G.bot(M) >= 0){
        if(!once(code, L.version)) return { idle:true };
        const ph = M.phase;
        let k = 0;
        do{ G.botMove(M); k++; } while(k < 8 && M.status==="play" && G.sim(M) && M.phase===ph && G.bot(M) >= 0);
      }
      else if(L.deadline!=null && L.now >= L.deadline){
        if(L.cur.until!=null && G.timed) G.timed(M);
        else for(const s of G.due(M)){
          const p = L.seats.find(x=> x.seat===s);
          if(p && !p.bot && !p.solo){ G.auto(M, s); timed.push(s); evs.push({ seat:s, kind:"timeout", data:{} }); }
        }
        if(L.cur.until==null && !timed.length) return { idle:true };
      }
      else return { idle:true };
      return (await save(L, M, G, { timed, evs })) ? { ok:true } : null;
    }));
    return reply({ error:"Unknown request" }, 400);
  }catch(e){
    SEEN.delete(code);
    return reply({ error:String((e && e.message) || e) }, 400);
  }
});
