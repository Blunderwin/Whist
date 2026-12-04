// @ts-nocheck
// cw-bot (HANDOFF §17): moves for a bot seat at an online table. The engine below is a hand copy of index.html,
// BOT_VERSION through botPlay plus roundScore and OL_RANKS; re-copy it on every BOT_VERSION bump.
const SB_URL = Deno.env.get("SUPABASE_URL");
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || (JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default);
const CORS = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };

const OL_RANKS = "23456789TJQKA";
function roundScore(bid, tricks, st){
  if(bid==null || tricks==null) return 0;
  if(bid === tricks) return st.bonus + (st.addTricks ? tricks : 0);
  return st.failTricks ? tricks : 0;
}

const BOT_VERSION = 8;
const BOT_CFG = {
  easy:   { eps:0.2, bidNoise:1, samples:0,  bidSamples:0,  voids:false, weigh:false, spite:0,   temp:0, boost:{} },
  medium: { eps:0,   bidNoise:0, samples:12, bidSamples:12, voids:true,  weigh:false, spite:0.5, temp:1, boost:{} },
  hard:   { eps:0,   bidNoise:0, samples:40, bidSamples:36, voids:true,  weigh:true,  spite:1,   temp:0, boost:{ 7:2, 8:6 } }
};
function bBudget(C, v, n){ let m = 1; for(const [ver, x] of Object.entries(C.boost)) if(v >= +ver) m = x; return n*m; }
const BOT_PERSONAS = [
  { key:"banker",    name:"Banker",    bias:-0.15, grab:0,    spite:0.1,  blurb:"bids low and banks it" },
  { key:"gambler",   name:"Gambler",   bias:0.15,  grab:0.5,  spite:0.15, blurb:"backs a long suit to pick trumps" },
  { key:"hustler",   name:"Hustler",   bias:0,     grab:0.25, spite:0.35, blurb:"breaks a rival's contract when it pays" },
  { key:"professor", name:"Professor", bias:0,     grab:0,    spite:0.25, blurb:"plays the percentages" },
  { key:"shark",     name:"Shark",     bias:0.1,   grab:0.25, spite:0.3,  blurb:"keeps the leader honest" },
  { key:"nan",       name:"Nan",       bias:-0.1,  grab:0,    spite:0.05, blurb:"plays fair, mostly" }
];

const BS = "SHDC";
const bcInt = c=> BS.indexOf(c[1])*13 + OL_RANKS.indexOf(c[0]);
const bcStr = i=> OL_RANKS[i%13] + BS[(i/13)|0];
const bSuit = i=> (i/13)|0;
const bRank = i=> i%13;
function bShuffle(a){ for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; }
function bBeats(c, b, t){ const sc = bSuit(c), sb = bSuit(b); return sc===sb ? bRank(c) > bRank(b) : sc===t; }
function bLegal(hand, led){ if(led < 0) return hand; const f = hand.filter(c=> bSuit(c)===led); return f.length ? f : hand; }

function bGone(cards){ const g = [0,0,0,0]; for(const c of cards) g[bSuit(c)] |= 1 << bRank(c); return g; }
function bPolicy(hand, trick, t, need, n, gone, v){
  const led = trick.length ? bSuit(trick[0].c) : -1, legal = bLegal(hand, led);
  if(legal.length===1) return legal[0];
  const pw = c=> bRank(c) + (bSuit(c)===t ? 13 : 0);
  const seen = bGone(hand); if(gone) for(let s=0;s<4;s++) seen[s] |= gone[s];
  const top = c=> (seen[bSuit(c)] >> (bRank(c)+1)) === (8191 >> (bRank(c)+1));
  if(v >= 4 && need > 0 && t >= 0 && need <= hand.filter(c=> bSuit(c)===t && top(c)).length) need = 0;
  let lo = legal[0];
  for(const c of legal) if(pw(c) < pw(lo)) lo = c;
  if(led < 0){
    if(v < 3){
      if(need <= 0) return lo;
      const lv = c=> bRank(c)*2 + (bSuit(c)===t ? 1 : 0);
      return legal.reduce((a,c)=> lv(c) > lv(a) ? c : a);
    }
    let pick = -1;
    if(v >= 5 && need > 0 && t >= 0){
      let out = 13; for(let x = seen[t]; x; x &= x-1) out--;
      if(out && legal.filter(c=> bSuit(c)===t).length >= out) for(const c of legal) if(bSuit(c)===t && top(c) && (pick < 0 || pw(c) < pw(pick))) pick = c;
      if(pick >= 0) return pick;
    }
    for(const c of legal) if(top(c)===(need > 0) && (pick < 0 || pw(c) < pw(pick))) pick = c;
    return pick < 0 ? lo : pick;
  }
  let best = trick[0].c;
  for(const e of trick) if(bBeats(e.c, best, t)) best = e.c;
  let wLo = -1, wHi = -1, lHi = -1;
  const dz = v >= 6 ? c=> bRank(c)*2 + (bSuit(c)===t ? 1 : 0) : pw;
  for(const c of legal){
    if(bBeats(c, best, t)){ if(wLo < 0 || pw(c) < pw(wLo)) wLo = c; if(wHi < 0 || pw(c) > pw(wHi)) wHi = c; }
    else if(lHi < 0 || dz(c) > dz(lHi)) lHi = c;
  }
  if(need > 0) return wLo < 0 ? lo : (trick.length===n-1 || bSuit(wHi)!==led) ? wLo : wHi;
  return lHi >= 0 ? lHi : wHi;
}
function bRollout(hands, bids, won, trick, turn, t, n, first, gone, v){
  hands = hands.map(h=> h.slice()); won = won.slice(); trick = trick.slice(); gone = gone ? gone.slice() : [0,0,0,0];
  while(hands[turn].length){
    const h = hands[turn], need = bids[turn] - won[turn];
    const c = first!=null ? first : bPolicy(h, trick, t, need < 0 || need > h.length ? 1 : need, n, gone, v);
    first = null;
    h.splice(h.indexOf(c), 1);
    gone[bSuit(c)] |= 1 << bRank(c);
    trick.push({ s:turn, c });
    if(trick.length===n){ let w = trick[0]; for(const e of trick) if(bBeats(e.c, w.c, t)) w = e; won[w.s]++; trick = []; turn = w.s; }
    else turn = (turn+1) % n;
  }
  return won;
}
function bEst(hand, t, n){
  const len = [0,0,0,0]; for(const c of hand) len[bSuit(c)]++;
  const crowd = n<=3 ? 1.15 : n>=6 ? 0.8 : 1;
  let e = 0;
  for(const c of hand){
    const s = bSuit(c), r = bRank(c), L = len[s];
    if(s===t) e += r===12 ? 1 : r===11 ? (L>=2 ? 0.9 : 0.55) : r===10 ? (L>=3 ? 0.7 : 0.35) : (L>=3 ? 0.45 : 0.15);
    else e += (r===12 ? 0.85 : r===11 ? (L>=2 ? 0.5 : 0.2) : r===10 ? (L>=3 ? 0.25 : 0.05) : 0) * crowd;
  }
  if(t==null || t < 0) for(const L of len) if(L > 4) e += (L-4) * (t==null ? 0.3 : 0.25);
  return Math.min(e, hand.length);
}
function bBestTrump(hand, n){
  let best = -1, bv = bEst(hand, -1, n) - 0.3;
  for(let s=0;s<4;s++){ const v = bEst(hand, s, n); if(v > bv){ bv = v; best = s; } }
  return best;
}
function bChoose(U, temp){
  let m = 0; U.forEach((u,i)=>{ if(u > U[m]) m = i; });
  if(!(temp > 0)) return m;
  const p = U.map(u=> Math.exp((u - U[m]) / temp)), tot = p.reduce((a,b)=> a+b, 0);
  let r = Math.random()*tot;
  for(let i=0;i<p.length;i++){ r -= p[i]; if(r < 0) return i; }
  return m;
}
function bUtil(k, bids, won, lam){
  const u = roundScore(bids[k.me], won[k.me], k.settings);
  if(k.v >= 7){
    const sc = 7*Math.sqrt(k.left) + 2, me = k.tot[k.me] + u;
    let p = 1;
    for(let s=0;s<k.n;s++) if(s!==k.me) p /= 1 + Math.exp((k.tot[s] + roundScore(bids[s], won[s], k.settings) - me)/sc);
    return 0.75 * p * sc * 2**k.n / (k.n - 1) + 0.25 * u;
  }
  if(!lam) return u;
  let top = -Infinity;
  for(let s=0;s<k.n;s++) if(s!==k.me) top = Math.max(top, k.tot[s] + roundScore(bids[s], won[s], k.settings));
  return u - lam * top;
}
function bDeal(pool, caps, voids){
  const m = caps.length, open = (s, bit)=> !(voids && (voids[s] & bit));
  for(let tries=0; tries<(voids ? 12 : 1); tries++){
    const p = bShuffle(pool.slice()), cap = caps.slice(), out = caps.map(()=> []);
    let ok = true;
    for(const c of p){
      const bit = 1 << bSuit(c); let tot = 0;
      for(let s=0;s<m;s++) if(cap[s] && open(s, bit)) tot += cap[s];
      if(!tot){ ok = false; break; }
      let r = Math.floor(Math.random()*tot), pick = -1;
      for(let s=0;s<m;s++) if(cap[s] && open(s, bit)){ if(r < cap[s]){ pick = s; break; } r -= cap[s]; }
      out[pick].push(c); cap[pick]--;
    }
    if(ok) return out;
  }
  const p = bShuffle(pool.slice()); let i = 0;
  return caps.map(x=>{ const h = p.slice(i, i+x); i += x; return h; });
}
function bSample(k, voids){
  const seen = new Set(k.hand.concat(k.played)), pool = [];
  for(let c=0;c<52;c++) if(!seen.has(c)) pool.push(c);
  const caps = k.counts.map((x,s)=> s===k.me ? 0 : x);
  caps.push(pool.length - caps.reduce((a,b)=> a+b, 0));
  const out = bDeal(pool, caps, voids ? k.voids : null);
  out[k.me] = k.hand.slice(); out.length = k.n;
  return out;
}
function bWeight(k, hs){
  let lw = 0;
  for(let s=0;s<k.n;s++){
    if(s===k.me || k.bids[s]==null) continue;
    const d = k.bids[s] - bEst(hs[s].concat(k.playedBy[s]), s===k.trumpsBy ? k.trumps : null, k.n);
    lw -= d*d/4;
  }
  return Math.exp(Math.max(lw, -8));
}

function botBid(k){
  const P = k.persona, C = BOT_CFG[k.level], n = k.n, opts = [];
  for(let b=0;b<=k.cards;b++) if(b!==k.ban) opts.push(b);
  if(!C.bidSamples){
    const e = bEst(k.hand, null, n) + P.bias*0.4 + (Math.random()*2-1)*C.bidNoise;
    let best = opts[0]; for(const b of opts) if(Math.abs(b-e) < Math.abs(best-e)) best = b;
    return best;
  }
  const order = []; for(let i=1;i<=n;i++) order.push((k.dealer+i) % n);
  const later = order.slice(order.indexOf(k.me)+1);
  const hookOn = k.settings.hook && !(k.lastHand && k.settings.relaxLast);
  const lam = P.spite*C.spite, U = opts.map(()=> 0), zero = Array(n).fill(0);
  let W = 0;
  for(let i=0, N = bBudget(C, k.v, C.bidSamples); i<N; i++){
    const hs = bSample(k, false), w = C.weigh ? bWeight(k, hs) : 1, est = hs.map(h=> bEst(h, null, n)), tr = hs.map(h=> bBestTrump(h, n));
    W += w;
    opts.forEach((b,j)=>{
      const bids = k.bids.slice(); bids[k.me] = b;
      for(const s of later){
        let x = Math.max(0, Math.min(k.cards, Math.round(est[s])));
        if(s===k.dealer && hookOn){
          const ban = k.cards - bids.reduce((a,v,q)=> a + (q===s ? 0 : (v||0)), 0);
          if(x===ban) x = (est[s] >= x && x < k.cards) || x===0 ? x+1 : x-1;
        }
        bids[s] = x;
      }
      let pk = order[0]; for(const s of order) if(bids[s] > bids[pk]) pk = s;
      const won = bRollout(hs, bids, zero, [], order[0], tr[pk], n, null, null, k.v);
      U[j] += w * (bUtil(k, bids, won, lam) + (pk===k.me ? P.grab : 0));
    });
  }
  return opts[bChoose(opts.map((b,j)=> U[j]/W + P.bias*b), C.temp)];
}
function botTrumps(k){
  const C = BOT_CFG[k.level], codes = ["N","S","H","D","C"], ts = [-1,0,1,2,3];
  if(!C.samples) return codes[ts.indexOf(bBestTrump(k.hand, k.n))];
  const lam = k.persona.spite*C.spite, U = [0,0,0,0,0], zero = Array(k.n).fill(0);
  let W = 0;
  for(let i=0, N = bBudget(C, k.v, C.samples); i<N; i++){
    const hs = bSample(k, false), w = C.weigh ? bWeight(k, hs) : 1;
    W += w;
    ts.forEach((t,j)=>{ U[j] += w * bUtil(k, k.bids, bRollout(hs, k.bids, zero, [], k.lead, t, k.n, null, null, k.v), lam); });
  }
  return codes[bChoose(U.map(u=> u/W), C.temp)];
}
function botPlay(k){
  const C = BOT_CFG[k.level], led = k.trick.length ? bSuit(k.trick[0].c) : -1, legal = bLegal(k.hand, led);
  if(legal.length===1) return legal[0];
  const t = k.trumps, need = k.bids[k.me] - k.won[k.me], gone = bGone(k.played);
  if(!C.samples){
    if(Math.random() < C.eps) return legal[Math.floor(Math.random()*legal.length)];
    return bPolicy(k.hand, k.trick, t, need < 0 || need > k.hand.length ? 1 : need, k.n, gone, k.v);
  }
  const lam = k.persona.spite*C.spite, U = legal.map(()=> 0);
  let W = 0;
  for(let i=0, N = bBudget(C, k.v, C.samples); i<N; i++){
    const hs = bSample(k, C.voids), w = C.weigh ? bWeight(k, hs) : 1;
    W += w;
    legal.forEach((c,j)=>{ U[j] += w * bUtil(k, k.bids, bRollout(hs, k.bids, k.won, k.trick, k.me, t, k.n, c, gone, k.v), lam); });
  }
  return legal[bChoose(U.map(u=> u/W), C.temp)];
}

function ban(f){
  const st = f.settings;
  if(f.phase!=="bid" || f.me!==f.dealer || !st.hook || (f.roundIdx===st.startCards-1 && st.relaxLast)) return null;
  const x = f.cards - f.bids.reduce((a,b,i)=> a + (i===f.dealer ? 0 : (b||0)), 0);
  return x>=0 && x<=f.cards ? x : null;
}
function know(f){
  const n = f.n, voids = Array(n+1).fill(0), playedBy = Array.from({length:n}, ()=> []), played = [];
  for(const tk of [...f.plays.map(x=> x.cards), f.trick]){
    if(!tk.length) continue;
    const L = BS.indexOf(tk[0].c[1]);
    for(const e of tk){ const ci = bcInt(e.c); played.push(ci); playedBy[e.s].push(ci); if(bSuit(ci)!==L) voids[e.s] |= 1 << L; }
  }
  const tot = Array(n).fill(0);
  for(const r of f.rounds) for(let i=0;i<n;i++) tot[i] += roundScore(r.bids[i], r.tricks[i], f.settings);
  return { n, me:f.me, settings:f.settings, cards:f.cards, dealer:f.dealer, lead:(f.dealer+1) % n, lastHand:f.roundIdx===f.settings.startCards-1,
    hand:f.hand.map(bcInt), bids:f.bids.slice(), trumps:f.trumps==null ? null : BS.indexOf(f.trumps), trumpsBy:f.trumpsBy,
    won:f.tricks.slice(), trick:f.trick.map(e=> ({ s:e.s, c:bcInt(e.c) })), played, playedBy, voids,
    counts:f.counts, tot, ban:ban(f), persona:BOT_PERSONAS.find(p=> p.key===f.bot.persona) || BOT_PERSONAS[3],
    level:BOT_CFG[f.bot.level] ? f.bot.level : "medium", v:BOT_VERSION, left:f.settings.startCards - 1 - f.roundIdx };
}
function think(f){
  const k = know(f);
  if(f.phase==="bid") return String(botBid(k));
  if(f.phase==="trumps") return botTrumps(k);
  return bcStr(botPlay(k));
}
function safe(f){
  if(f.phase==="bid") return String(ban(f)===0 ? 1 : 0);
  if(f.phase==="trumps") return "N";
  const led = f.trick.length ? f.trick[0].c[1] : null;
  return f.hand.find(x=> x[1]===led) || f.hand[0];
}

async function rpc(fn, args){
  const h = { "Content-Type":"application/json", apikey:SB_KEY };
  if(SB_KEY.startsWith("eyJ")) h.Authorization = "Bearer " + SB_KEY;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method:"POST", headers:h, body:JSON.stringify(args) });
  const t = await r.text();
  if(!r.ok) throw new Error(t || ("HTTP " + r.status));
  return t ? JSON.parse(t) : null;
}
const reply = (o, status = 200)=> new Response(JSON.stringify(o), { status, headers:{ ...CORS, "Content-Type":"application/json" } });

Deno.serve(async req=>{
  if(req.method==="OPTIONS") return new Response("ok", { headers:CORS });
  let code = "";
  try{ code = String((await req.json()).code || "").trim().slice(0, 8); }catch(_){}
  if(!code) return reply({ v:BOT_VERSION });
  try{
    const f = await rpc("cw_ol_bot_know", { p_code:code });
    if(!f) return reply({ idle:true, v:BOT_VERSION });
    const send = m=> rpc("cw_ol_bot_move", { p_code:code, p_version:f.version, p_seat:f.me, p_move:m, p_bv:BOT_VERSION });
    let move;
    try{ move = think(f); }catch(e){ console.warn("Engine failed, playing safe:", e); move = safe(f); }
    let moved;
    try{ moved = await send(move); }
    catch(e){
      const s = safe(f);
      if(s===move) throw e;
      console.warn("Move refused, playing safe:", e);
      moved = await send(s);
    }
    return reply({ moved, v:BOT_VERSION });
  }catch(e){
    return reply({ error:String(e && e.message || e) }, 500);
  }
});
