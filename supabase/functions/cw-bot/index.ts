// @ts-nocheck
// cw-bot (HANDOFF §17): moves for a bot seat at an online table. Whist's engine, Bridge's BRIDGE (§18 Online bots) and Cribbage's CRIB (§26 Bots)
// are written by tools/cwbot.mjs from index.html between their engine markers: never by hand. Re-run it and redeploy after any bot engine or BOT_CFG change.
const SB_URL = Deno.env.get("SUPABASE_URL");
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || (JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default);
const CORS = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };

// >>> whist engine: written by tools/cwbot.mjs from index.html; don't edit by hand.
const OL_RANKS = "23456789TJQKA";
function roundScore(bid, tricks, st){
  if(bid==null || tricks==null) return 0;
  if(bid === tricks) return st.bonus + (st.addTricks ? tricks : 0);
  return st.failTricks ? tricks : 0;
}
function bidOrder(round, n){
  const o=[]; for(let i=1;i<=n;i++) o.push((round.dealerIndex + i) % n); return o;
}
function highestBidder(g, r){
  const order = bidOrder(r, g.players.length);
  let best=-Infinity, who=null;
  for(const pi of order){ const b=r.bids[pi]; if(b!=null && b>best){ best=b; who=pi; } }
  return who;
}
const BOT_VERSION = 4;
const BOT_CFG = {
  easy:   { eps:0.2, bidNoise:1, samples:0,   bidSamples:0,   voids:false, weigh:false, temp:0 },
  medium: { eps:0,   bidNoise:0, samples:12,  bidSamples:12,  voids:true,  weigh:false, temp:1, v3:{ samples:30, bidSamples:30, weigh:true, temp:0.5 } },
  hard:   { eps:0,   bidNoise:0, samples:240, bidSamples:216, voids:true,  weigh:true,  temp:0, own:true, v4:{ plain:true, samples:1920 } },
  expert:     { eps:0, bidNoise:0, samples:240, bidSamples:216, voids:true, weigh:true,  temp:0, own:true, team:true, exact:{ cards:16, samples:40 }, v4:{ sumt:1, last:2, made:20, wild:2, exact:null, samples:960, bidSamples:864 } },
  impossible: { eps:0, bidNoise:0, samples:1,   bidSamples:1,   voids:true, weigh:false, temp:0, own:true, team:true, peek:true, exact:{ cards:28, samples:1 }, v4:{ sumt:1, exact:{ cards:28, samples:1, nodes:2000000 } } }
};
const BOT_PERSONAS = [
  { key:"banker",    name:"Banker",    bias:-0.15, grab:0    },
  { key:"gambler",   name:"Gambler",   bias:0.15,  grab:0.5  },
  { key:"hustler",   name:"Hustler",   bias:0,     grab:0.25 },
  { key:"professor", name:"Professor", bias:0,     grab:0    },
  { key:"shark",     name:"Shark",     bias:0.1,   grab:0.25 },
  { key:"nan",       name:"Nan",       bias:-0.1,  grab:0    }
];
const BS = "SHDC";
const bcInt = c=> BS.indexOf(c[1])*13 + OL_RANKS.indexOf(c[0]);
const bcStr = i=> OL_RANKS[i%13] + BS[(i/13)|0];
const bSuit = i=> (i/13)|0;
const bRank = i=> i%13;
const B_EXACT = 120000;
const B_MADE = 3;
const B_STATS = { exact:0, dead:0 };
function bShuffle(a){ for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; }
function bBeats(c, b, t){ const sc = bSuit(c), sb = bSuit(b); return sc===sb ? bRank(c) > bRank(b) : sc===t; }
function bLegal(hand, led){ if(led < 0) return hand; const f = hand.filter(c=> bSuit(c)===led); return f.length ? f : hand; }
function bPolicy(hand, trick, t, need, n, f){
  if(!trick.length) return bPick(hand, -1, -1, 0, t, need, n, f);
  let best = trick[0].c;
  for(const e of trick) if(bBeats(e.c, best, t)) best = e.c;
  return bPick(hand, bSuit(trick[0].c), best, trick.length, t, need, n, f);
}
function bPick(hand, led, best, tl, t, need, n, f){
  let legal = hand;
  if(led >= 0){
    let m = 0;
    for(const c of hand) if(bSuit(c)===led) m++;
    if(m && m < hand.length){ legal = []; for(const c of hand) if(bSuit(c)===led) legal.push(c); }
  }
  if(legal.length===1) return legal[0];
  let lo = legal[0], plo = bRank(lo) + (bSuit(lo)===t ? 13 : 0);
  for(const c of legal){ const p = bRank(c) + (bSuit(c)===t ? 13 : 0); if(p < plo){ lo = c; plo = p; } }
  if(f && f.patient && t >= 0 && need > 0 && need < hand.length){
    const pw = c=> bRank(c) + (bSuit(c)===t ? 13 : 0);
    let sure = 0;
    while(sure < 13 && hand.includes(t*13 + 12 - sure)) sure++;
    if(sure >= need){
      const keep = legal.filter(c=> bSuit(c)!==t || bRank(c) < 13 - sure);
      if(!keep.length) return lo;
      if(led < 0) return keep.reduce((a,c)=> pw(c) < pw(a) ? c : a);
      const lose = keep.filter(c=> !bBeats(c, best, t));
      if(lose.length) return lose.reduce((a,c)=> pw(c) > pw(a) ? c : a);
      return keep.length < legal.length ? t*13 + 13 - sure : keep.reduce((a,c)=> pw(c) > pw(a) ? c : a);
    }
  }
  if(led < 0){
    if(need <= 0) return lo;
    let hi = legal[0], vh = bRank(hi)*2 + (bSuit(hi)===t ? 1 : 0);
    for(const c of legal){ const v = bRank(c)*2 + (bSuit(c)===t ? 1 : 0); if(v > vh){ hi = c; vh = v; } }
    return hi;
  }
  let wLo = -1, wHi = -1, lHi = -1, pLo = 0, pHi = 0, pL = 0;
  for(const c of legal){
    const p = bRank(c) + (bSuit(c)===t ? 13 : 0);
    if(bBeats(c, best, t)){ if(wLo < 0 || p < pLo){ wLo = c; pLo = p; } if(wHi < 0 || p > pHi){ wHi = c; pHi = p; } }
    else if(lHi < 0 || p > pL){ lHi = c; pL = p; }
  }
  if(need > 0){
    if(wLo < 0) return lo;
    if(tl===n-1 || bSuit(wHi)!==led) return wLo;
    return f && f.hold && need < hand.length && bRank(wHi) < 12 ? lo : f && f.cheap ? wLo : wHi;
  }
  return lHi >= 0 ? lHi : wHi;
}
function bRollout(hands, bids, won, trick, turn, t, n, first, team, f){
  hands = hands.map(h=> h.slice()); won = won.slice();
  const foes = team && team.includes(false) ? team.flatMap((m,s)=> m ? [] : [s]) : null;
  let tl = trick.length, led = tl ? bSuit(trick[0].c) : -1, top = tl ? trick[0].c : -1, ws = tl ? trick[0].s : -1;
  for(const e of trick) if(bBeats(e.c, top, t)){ top = e.c; ws = e.s; }
  while(hands[turn].length){
    const h = hands[turn];
    let need = bids[turn] - won[turn], g = f;
    if(need < 0 || need > h.length){ need = foes && team[turn] ? bFoil(foes, bids, won, hands) : 1; g = null; }
    const c = first!=null ? first : bPick(h, led, top, tl, t, need, n, g);
    first = null;
    h.splice(h.indexOf(c), 1);
    if(!tl){ led = bSuit(c); top = c; ws = turn; }
    else if(bBeats(c, top, t)){ top = c; ws = turn; }
    if(++tl===n){ won[ws]++; tl = 0; led = -1; turn = ws; }
    else turn = (turn+1) % n;
  }
  return won;
}
function bFoil(foes, bids, won, hands){
  let duck = false;
  for(const s of foes){ const d = bids[s] - won[s]; if(d > 0 && d <= hands[s].length) return 1; if(d===0) duck = true; }
  return duck ? 0 : 1;
}
function bFoilC(foes, bids, won, C){
  let duck = false;
  for(const s of foes){ const d = bids[s] - won[s]; if(d > 0 && d <= C[s]) return 1; if(d===0) duck = true; }
  return duck ? 0 : 1;
}
function bRoll4(hands, bids, won, trick, turn, t, n, first, team, f, me = -1){
  if(f && f.patient) return bRollout(hands, bids, won, trick, turn, t, n, first, team, f);
  const M = bRoll4.m || (bRoll4.m = new Int32Array(28)), C = bRoll4.c || (bRoll4.c = new Int32Array(7));
  M.fill(0);
  for(let s=0;s<n;s++){ const h = hands[s]; C[s] = h.length; for(const c of h) M[s*4 + ((c/13)|0)] |= 1 << (c%13); }
  won = won.slice();
  const foes = team && team.includes(false) ? team.flatMap((m,s)=> m ? [] : [s]) : null;
  let tl = trick.length, led = tl ? bSuit(trick[0].c) : -1, top = tl ? trick[0].c : -1, ws = tl ? trick[0].s : -1;
  for(const e of trick) if(bBeats(e.c, top, t)){ top = e.c; ws = e.s; }
  while(C[turn]){
    let need = bids[turn] - won[turn], g = f;
    if(need < 0 || need > C[turn]){ need = foes && team[turn] ? bFoilC(foes, bids, won, C) : f && f.foil && !team ? bFoilC((bRoll4.o ||= [])[n*8 + turn] ||= Array.from({length:n}, (_,q)=> q).filter(q=> q!==turn), bids, won, C) : 1; g = null; }
    const jp = !f ? 0 : team ? (f.jit && !team[turn] ? f.jit : 0) : f.hjit && turn!==me ? f.hjit : 0;
    const c = first!=null ? first : jp && Math.random() < jp ? bRand4(M, C, turn, led) : bPick4(M, C, turn, led, top, tl, t, need, n, g);
    first = null;
    M[turn*4 + ((c/13)|0)] &= ~(1 << (c%13)); C[turn]--;
    if(!tl){ led = (c/13)|0; top = c; ws = turn; }
    else if(bBeats(c, top, t)){ top = c; ws = turn; }
    if(++tl===n){ won[ws]++; tl = 0; led = -1; turn = ws; }
    else turn = (turn+1) % n;
  }
  return won;
}
function bPick4(M, C, s, led, best, tl, t, need, n, f){
  const o = s*4, fl = led >= 0 && M[o+led]!==0;
  if(fl){ const x = M[o+led]; if(!(x & (x-1))) return led*13 + 31 - Math.clz32(x); }
  else if(C[s]===1){ for(let u=0;u<4;u++) if(M[o+u]) return u*13 + 31 - Math.clz32(M[o+u]); }
  const u0 = fl ? led : 0, u1 = fl ? led : 3;
  let lo = -1, plo = 99;
  for(let u=u0;u<=u1;u++){ const x = M[o+u]; if(!x) continue; const r = 31 - Math.clz32(x & -x), p = r + (u===t ? 13 : 0); if(p < plo){ plo = p; lo = u*13 + r; } }
  if(led < 0){
    if(need <= 0) return lo;
    let hi = -1, vh = -1;
    for(let u=0;u<4;u++){ const x = M[o+u]; if(!x) continue; const r = 31 - Math.clz32(x), v = r*2 + (u===t ? 1 : 0); if(v > vh){ vh = v; hi = u*13 + r; } }
    return hi;
  }
  const bs = (best/13)|0, br = best % 13;
  let wLo = -1, wHi = -1, lHi = -1, pL = -1;
  for(let u=u0;u<=u1;u++){
    const x = M[o+u];
    if(!x) continue;
    const win = u===bs ? x & ~((2 << br) - 1) : u===t ? x : 0, lose = x & ~win;
    if(win){ wLo = u*13 + 31 - Math.clz32(win & -win); wHi = u*13 + 31 - Math.clz32(win); }
    if(lose){ const r = 31 - Math.clz32(lose), p = r + (u===t ? 13 : 0); if(p > pL){ pL = p; lHi = u*13 + r; } }
  }
  if(need > 0){
    if(wLo < 0) return lo;
    if(tl===n-1 || ((wHi/13)|0)!==led) return wLo;
    return f && f.hold && need < C[s] && wHi % 13 < 12 ? lo : f && f.cheap ? wLo : wHi;
  }
  return lHi >= 0 ? lHi : wHi;
}
function bRand4(M, C, s, led){
  const o = s*4, fl = led >= 0 && M[o+led]!==0;
  let m = C[s];
  if(fl){ m = 0; for(let x = M[o+led]; x; x &= x-1) m++; }
  let r = Math.floor(Math.random()*m);
  for(let u = fl ? led : 0; u <= (fl ? led : 3); u++) for(let x = M[o+u]; x; x &= x-1) if(!r--) return u*13 + 31 - Math.clz32(x & -x);
  return -1;
}
function bExact(k, B, hs, bids, won, trick, turn, t, first){
  const n = k.n, team = k.team;
  if(!team || !team.includes(false) || hs.reduce((a,h)=> a + h.length, 0) > B.cards){ B.dead = true; return null; }
  hs = hs.map(h=> h.slice()); won = won.slice();
  let tk = trick.slice();
  const foes = team.flatMap((x,q)=> x ? [] : [q]), memo = B.memo || new Map();
  const live = c=> tk.some(e=> e.c===c) || hs.some(h=> h.includes(c));
  const go = (s, f, a, b)=>{
    if(--B.n < 0 || (B.until && !(B.n & 4095) && performance.now() > B.until)) throw B;
    const h = hs[s];
    if(!h.length) return [bUtil(k, bids, won), won.slice()];
    const key = f==null && !tk.length ? (B.memo ? t + "|" + bids.join() + "|" : "") + s + "|" + won.join() + "|" + hs.map(x=> x.join()).join("/") : null, hit = key && memo.get(key);
    if(hit && (hit.f===0 || (hit.f > 0 ? hit.r[0] >= b : hit.r[0] <= a))) return hit.r;
    const max = team[s], a0 = a, b0 = b;
    let moves = [f];
    if(f==null){
      const m = bLegal(h, tk.length ? bSuit(tk[0].c) : -1).slice().sort((x,y)=> x - y);
      moves = m.filter((c,i)=>{ if(!i || bSuit(m[i-1])!==bSuit(c)) return true; for(let x=m[i-1]+1; x<c; x++) if(live(x)) return true; return false; });
      const need = bids[s] - won[s], dead = need < 0 || need > h.length, p = bPolicy(h, tk, t, dead ? (max ? bFoil(foes, bids, won, hs) : 1) : need, n, dead || k.v < 4 ? null : bCfg(k));
      let j = -1;
      moves.forEach((c,i)=>{ if(bSuit(c)===bSuit(p) && c <= p) j = i; });
      if(j > 0) moves.unshift(moves.splice(j, 1)[0]);
    }
    let best = null;
    for(const c of moves){
      const i = h.indexOf(c);
      h.splice(i, 1); tk.push({ s, c });
      let prev = null, w = -1, next = (s+1) % n;
      if(tk.length===n){ let e0 = tk[0]; for(const e of tk) if(bBeats(e.c, e0.c, t)) e0 = e; w = e0.s; won[w]++; prev = tk; tk = []; next = w; }
      const r = go(next, null, a, b);
      if(prev){ tk = prev; won[w]--; }
      tk.pop(); h.splice(i, 0, c);
      if(!best || (max ? r[0] > best[0] : r[0] < best[0])) best = r;
      if(max) a = Math.max(a, r[0]); else b = Math.min(b, r[0]);
      if(a >= b) break;
    }
    if(key) memo.set(key, { r:best, f:best[0] <= a0 ? -1 : best[0] >= b0 ? 1 : 0 });
    return best;
  };
  try{ return go(turn, first ?? null, -Infinity, Infinity)[1]; }
  catch(e){ if(e!==B) throw e; B.dead = true; return null; }
}
function bSolo(k, B, hs, bids, won, trick, turn, t, first){
  const n = k.n;
  if(hs.reduce((a,h)=> a + h.length, 0) > B.cards){ B.dead = true; return null; }
  hs = hs.map(h=> h.slice()); won = won.slice();
  let tk = trick.slice();
  const memo = new Map();
  const live = c=> tk.some(e=> e.c===c) || hs.some(h=> h.includes(c));
  const go = (s, f)=>{
    if(--B.n < 0 || (B.until && !(B.n & 4095) && performance.now() > B.until)) throw B;
    const h = hs[s];
    if(!h.length) return [bids.map((_,q)=> bUtil(k, bids, won, q)), won.slice()];
    const key = f==null && !tk.length ? s + "|" + won.join() + "|" + hs.map(x=> x.join()).join("/") : null;
    if(key && memo.has(key)) return memo.get(key);
    let moves = [f];
    if(f==null){
      const m = bLegal(h, tk.length ? bSuit(tk[0].c) : -1).slice().sort((x,y)=> x - y);
      moves = m.filter((c,i)=>{ if(!i || bSuit(m[i-1])!==bSuit(c)) return true; for(let x=m[i-1]+1; x<c; x++) if(live(x)) return true; return false; });
    }
    let best = null;
    for(const c of moves){
      const i = h.indexOf(c);
      h.splice(i, 1); tk.push({ s, c });
      let prev = null, w = -1, next = (s+1) % n;
      if(tk.length===n){ let e0 = tk[0]; for(const e of tk) if(bBeats(e.c, e0.c, t)) e0 = e; w = e0.s; won[w]++; prev = tk; tk = []; next = w; }
      const r = go(next, null);
      if(prev){ tk = prev; won[w]--; }
      tk.pop(); h.splice(i, 0, c);
      if(!best || r[0][s] > best[0][s]) best = r;
    }
    if(key) memo.set(key, best);
    return best;
  };
  try{ return go(turn, first ?? null)[1]; }
  catch(e){ if(e!==B) throw e; B.dead = true; return null; }
}
function bOut(k, B, hs, bids, won, trick, turn, t, first){
  return (B && !B.dead && (k.team ? bExact : bSolo)(k, B, hs, bids, won, trick, turn, t, first)) || (k.v >= 4 ? bRoll4 : bRollout)(hs, bids, won, trick, turn, t, k.n, first, k.team, k.v >= 4 ? bCfg(k) : null, k.me);
}
function bTry(k, X, N, run){
  if(X && (k.team ? k.team.includes(false) : X.solo && k.v >= 4 && k.trumps!=null) && k.counts.reduce((a,x)=> a + x, 0) <= X.cards){
    const B = { n:X.nodes || B_EXACT, cards:X.cards, until:k.until, memo:X.share ? new Map() : null }, S = run(B, X.samples);
    B_STATS.exact++;
    if(!B.dead) return S;
    B_STATS.dead++;
  }
  return run(null, N);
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
function bUtil(k, bids, won, at = k.me){
  const X = k.v >= 4 ? bCfg(k) : null, sc = (7*Math.sqrt(k.left) + 2) * (X && X.spr || 1);
  if(k.team && k.team.includes(false)){
    const lam = X && (X.sumt ? X.sumt * k.team.filter(Boolean).length : X.sum), ys = [];
    let v = 0, mine = -Infinity, foe = -Infinity;
    for(let s=0;s<k.n;s++){
      const x = roundScore(bids[s], won[s], k.settings), y = ys[s] = k.tot[s] + x;
      if(k.team[s]){ v += x + (bids[s]===won[s] ? (X && X.made || B_MADE) : bids[s]==null ? 0 : -(X && X.wild || 0) * Math.abs(bids[s] - won[s])); mine = Math.max(mine, y); }
      else { v -= lam ? lam * x : x; foe = Math.max(foe, y); }
    }
    if(lam && X.last) for(let s=0;s<k.n;s++) if(k.team[s]) for(let q=0;q<k.n;q++) if(!k.team[q]) v += X.last * 4 * sc / (1 + Math.exp((ys[q] - ys[s])/sc));
    if(lam) return v;
    return 0.75 * 4 * sc / (1 + Math.exp((foe - mine)/sc)) + 0.25 * v;
  }
  const u = roundScore(bids[at], won[at], k.settings), me = k.tot[at] + u;
  let p = 1;
  for(let s=0;s<k.n;s++) if(s!==at) p /= 1 + Math.exp((k.tot[s] + roundScore(bids[s], won[s], k.settings) - me)/sc);
  const wq = X && X.wq != null ? X.wq : 0.25;
  return (1 - wq) * p * sc * 2**k.n / (k.n - 1) + wq * u;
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
  if(k.all) return k.all.map(h=> h.slice());
  const seen = new Set(k.hand.concat(k.played)), pool = [];
  for(let c=0;c<52;c++) if(!seen.has(c)) pool.push(c);
  const caps = k.counts.map((x,s)=> s===k.me ? 0 : x);
  caps.push(pool.length - caps.reduce((a,b)=> a+b, 0));
  const out = bDeal(pool, caps, voids ? k.voids : null);
  out[k.me] = k.hand.slice(); out.length = k.n;
  return out;
}
function bWeight(k, hs, read){
  const X = k.v >= 4 ? bCfg(k) : null, m = X && X.est2 ? B_EST2[k.n] : null, wd = (X && X.wd) || (m && X.est2===2 ? m.wd : 4);
  let lw = 0;
  for(let s=0;s<k.n;s++){
    if(s===k.me || k.bids[s]==null) continue;
    const h = hs[s].concat(k.playedBy[s]), d = k.bids[s] - (m ? bEst2(h, k.n) : bEst(h, s===k.trumpsBy ? k.trumps : null, k.n));
    lw -= d*d/wd;
  }
  if(read){
    const nth = Array(k.n).fill(0);
    k.seq.forEach((e,j)=>{
      const i = nth[e.s]++;
      if(e.s===k.me) return;
      const h = hs[e.s].concat(k.playedBy[e.s].slice(i)), need = k.bids[e.s] - e.w;
      if(bPolicy(h, k.seq.slice(j - e.at, j), k.trumps, need < 0 || need > h.length ? 1 : need, k.n)!==e.c) lw -= read;
    });
  }
  return Math.exp(Math.max(lw, -8));
}
function bCfg(k){ const C = BOT_CFG[k.level]; return k.v >= 4 && C.v4 ? { ...C, ...C.v3, ...C.v4 } : k.v >= 3 && C.v3 ? { ...C, ...C.v3 } : C; }
function botBid(k){
  const C = bCfg(k), P = C.team || (k.v >= 4 && C.plain) ? { bias:0, grab:0 } : k.persona, n = k.n, opts = [];
  for(let b=0;b<=k.cards;b++) if(b!==k.ban) opts.push(b);
  if(!C.bidSamples){
    const e = bEst(k.hand, null, n) + P.bias*0.4 + (Math.random()*2-1)*C.bidNoise;
    let best = opts[0]; for(const b of opts) if(Math.abs(b-e) < Math.abs(best-e)) best = b;
    return best;
  }
  const order = []; for(let i=1;i<=n;i++) order.push((k.dealer+i) % n);
  const later = order.slice(order.indexOf(k.me)+1);
  const hookOn = k.settings.hook && !(k.lastHand && k.settings.relaxLast);
  const zero = Array(n).fill(0), own = k.v >= 2 && C.own, mates = !!(k.all && k.team), fan = k.v >= 4 && C.spread, reply = k.v >= 4 && C.reply, otr = k.v >= 4 && C.otr, e2 = k.v >= 4 && C.est2;
  const S = bTry(k, C.exact && C.exact.bid ? { ...C.exact, cards:C.exact.bid } : C.exact, C.bidSamples, (B, N)=>{
    const U = opts.map(()=> 0), UT = opts.map(()=> [0,0,0,0,0]);
    let W = 0;
    for(let i=0; i<N && !(i && k.until && performance.now() > k.until); i++){
      const hs = bSample(k, false), w = C.weigh ? bWeight(k, hs) : 1, est = hs.map(h=> e2 ? bEst2(h, n) : bEst(h, null, n)), tr = hs.map(h=> bBestTrump(h, n));
      const fr = fan ? hs.map(()=> Math.random()) : null;
      W += w;
      opts.forEach((b,j)=>{
        const bids = k.bids.slice(); bids[k.me] = b;
        const guess = s=>{
          let x = Math.max(0, Math.min(k.cards, fr ? Math.floor(est[s]) + (fr[s] < est[s] % 1 ? 1 : 0) : Math.round(est[s])));
          if(s===k.dealer && hookOn){
            const ban = k.cards - bids.reduce((a,v,q)=> a + (q===s ? 0 : (v||0)), 0);
            if(x===ban) x = (est[s] >= x && x < k.cards) || x===0 ? x+1 : x-1;
          }
          return x;
        };
        later.forEach((s,li)=>{
          bids[s] = guess(s);
          if(mates ? !k.team[s] : !reply) return;
          const ban = s===k.dealer && hookOn ? k.cards - bids.reduce((a,v,q)=> a + (q===s ? 0 : (v||0)), 0) : -1;
          const g = bids[s], lo = mates ? 0 : Math.max(0, g-1), hi = mates ? k.cards : Math.min(k.cards, g+1);
          let bu = -Infinity, bx = g;
          for(let x=lo; x<=hi; x++){
            if(x===ban) continue;
            bids[s] = x;
            for(const q of later.slice(li+1)) bids[q] = guess(q);
            let p = order[0]; for(const q of order) if(bids[q] > bids[p]) p = q;
            const ts = mates && k.team[p] ? [-1,0,1,2,3] : [tr[p]];
            const u = Math.max(...ts.map(t=> bUtil(k, bids, (k.v >= 4 ? bRoll4 : bRollout)(hs, bids, zero, [], order[0], t, n, null, k.team, k.v >= 4 ? C : null, k.me), mates ? k.me : s)));
            if(u > bu){ bu = u; bx = x; }
          }
          bids[s] = bx;
        });
        let pk = order[0]; for(const s of order) if(bids[s] > bids[pk]) pk = s;
        if(own && (pk===k.me || (mates && k.team[pk]))){
          for(let q=0;q<5;q++) UT[j][q] += w * (bUtil(k, bids, bOut(k, B, hs, bids, zero, [], order[0], q-1)) + (pk===k.me ? P.grab : 0));
          return;
        }
        let won = null;
        if(otr && pk!==k.me){ let bu = -Infinity; for(let q=-1;q<4;q++){ const x = bOut(k, B, hs, bids, zero, [], order[0], q), u = bUtil(k, bids, x, pk); if(u > bu){ bu = u; won = x; } } }
        else won = bOut(k, B, hs, bids, zero, [], order[0], tr[pk]);
        U[j] += w * (bUtil(k, bids, won) + (pk===k.me ? P.grab : 0));
      });
    }
    return opts.map((b,j)=> (U[j] + Math.max(...UT[j]))/W + P.bias*b - (k.v >= 4 && C.shade ? C.shade * Math.max(0, b-2) : 0));
  });
  return opts[bChoose(S, C.temp)];
}
function botTrumps(k){
  const C = bCfg(k), codes = ["N","S","H","D","C"], ts = [-1,0,1,2,3];
  if(!C.samples) return codes[ts.indexOf(bBestTrump(k.hand, k.n))];
  const zero = Array(k.n).fill(0);
  const S = bTry(k, C.exact, C.samples, (B, N)=>{
    const U = [0,0,0,0,0];
    let W = 0;
    for(let i=0; i<N && !(i && k.until && performance.now() > k.until); i++){
      const hs = bSample(k, false), w = C.weigh ? bWeight(k, hs) : 1;
      W += w;
      ts.forEach((t,j)=>{ U[j] += w * bUtil(k, k.bids, bOut(k, B, hs, k.bids, zero, [], k.lead, t)); });
    }
    return U.map(u=> u/W);
  });
  return codes[bChoose(S, C.temp)];
}
function botPlay(k){
  const C = bCfg(k), led = k.trick.length ? bSuit(k.trick[0].c) : -1, legal = bLegal(k.hand, led);
  if(legal.length===1) return legal[0];
  const t = k.trumps, need = k.bids[k.me] - k.won[k.me];
  if(!C.samples){
    if(Math.random() < C.eps) return legal[Math.floor(Math.random()*legal.length)];
    return bPolicy(k.hand, k.trick, t, need < 0 || need > k.hand.length ? 1 : need, k.n);
  }
  const S = bTry(k, C.exact, C.samples, (B, N)=>{
    const U = legal.map(()=> 0);
    let W = 0;
    for(let i=0; i<N && !(i && k.until && performance.now() > k.until); i++){
      const hs = bSample(k, C.voids), w = C.weigh ? bWeight(k, hs, k.v >= 4 && C.read) : 1;
      W += w;
      legal.forEach((c,j)=>{ U[j] += w * bUtil(k, k.bids, bOut(k, B, hs, k.bids, k.won, k.trick, k.me, t, c)); });
    }
    return U.map(u=> u/W);
  });
  return legal[bChoose(S, C.temp)];
}
// <<< whist engine

function ban(f){
  const st = f.settings;
  if(f.phase!=="bid" || f.me!==f.dealer || !st.hook || (f.roundIdx===st.startCards-1 && st.relaxLast)) return null;
  const x = f.cards - f.bids.reduce((a,b,i)=> a + (i===f.dealer ? 0 : (b||0)), 0);
  return x>=0 && x<=f.cards ? x : null;
}
// prKnow's object from cw_ol__know's view: team from each seat's bot level (bots), every hand (all) only for an Impossible seat, and until,
// the deadline that ends sample loops and exact solves well inside the 2s CPU cap.
function know(f){
  const n = f.n, voids = Array(n+1).fill(0), playedBy = Array.from({length:n}, ()=> []), played = [], seq = [], wn = Array(n).fill(0);
  for(const [tk, win] of [...f.plays.map(x=> [x.cards, x.win]), [f.trick, -1]]){
    if(!tk.length) continue;
    const L = BS.indexOf(tk[0].c[1]);
    tk.forEach((e,at)=>{ const ci = bcInt(e.c); played.push(ci); playedBy[e.s].push(ci); if(bSuit(ci)!==L) voids[e.s] |= 1 << L; seq.push({ s:e.s, c:ci, at, w:wn[e.s] }); });
    if(win != null && win >= 0) wn[win]++;
  }
  const tot = Array(n).fill(0);
  for(const r of f.rounds) for(let i=0;i<n;i++) tot[i] += roundScore(r.bids[i], r.tricks[i], f.settings);
  const level = BOT_CFG[f.bot.level] ? f.bot.level : "medium", C = BOT_CFG[level];
  return { n, me:f.me, settings:f.settings, cards:f.cards, dealer:f.dealer, lead:(f.dealer+1) % n, lastHand:f.roundIdx===f.settings.startCards-1,
    hand:f.hand.map(bcInt), bids:f.bids.slice(), trumps:f.trumps==null ? null : BS.indexOf(f.trumps), trumpsBy:f.trumpsBy,
    won:f.tricks.slice(), trick:f.trick.map(e=> ({ s:e.s, c:bcInt(e.c) })), played, playedBy, voids, seq,
    counts:f.counts, tot, ban:ban(f), persona:BOT_PERSONAS.find(p=> p.key===f.bot.persona) || BOT_PERSONAS[3],
    level, v:BOT_VERSION, left:f.settings.startCards - 1 - f.roundIdx,
    team:C.team ? (f.bots || []).map(b=> b===level) : null, all:C.peek && f.all ? f.all.map(h=> h.map(bcInt)) : null, until:performance.now() + 1500 };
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

// >>> bridge engine: written by tools/cwbot.mjs from index.html; don't edit by hand.
const BRIDGE = (()=>{
const OL_SUIT = { S:"\u2660\uFE0E", H:"\u2665\uFE0E", D:"\u2666\uFE0E", C:"\u2663\uFE0E" };
const BR_NAMES = ["North", "East", "South", "West"], BR_STRAINS = "CDHSN";
const brIsBid = call=> /^[1-7][CDHSN]$/.test(call);
const brRankOf = call=> (call[0] - 1) * 5 + BR_STRAINS.indexOf(call[1]);
function brStrainHTML(st){ return st==="N" ? "NT" : `<span class="${st==="H" || st==="D" ? "r" : ""}">${OL_SUIT[st]}</span>`; }
function brCallHTML(call){ return call==="P" ? "No bid" : call==="X" ? "Double" : call==="XX" ? "Redouble" : call[0] + brStrainHTML(call[1]); }
function brLastBid(a){ return a.findLast(e=> brIsBid(e.call)) || null; }
function brCalls(a, s){
  const last = brLastBid(a), act = a.findLast(e=> e.call!=="P"), opp = !!act && (act.s & 1)!==(s & 1);
  return { min:last ? brRankOf(last.call) + 1 : 0, X:opp && brIsBid(act.call), XX:opp && act.call==="X" };
}
const BR_HCP = { A:4, K:3, Q:2, J:1 }, BR_SUITS = "SHDC", BR_GAME = { C:5, D:5, H:4, S:4, N:3 }, BR_KC = { "5C":[1, 4, 5], "5D":[0, 3], "5H":[2], "5S":[2] };
function brEval(hand){
  const len = { S:0, H:0, D:0, C:0 };
  let hcp = 0;
  for(const c of hand){ len[c[1]]++; hcp += BR_HCP[c[0]] || 0; }
  const ls = Object.values(len), best = [...BR_SUITS].reduce((b, s)=> len[s] > len[b] ? s : b, "S");
  return { hand, hcp, len, best, clear:len[best] >= 5, flat:ls.slice().sort().join("")==="3334", tp:hcp + ls.reduce((t, n)=> t + Math.max(0, n - 4), 0) };
}
const brSup = (e, t)=> e.hcp + [...BR_SUITS].reduce((n, s)=> n + (s===t ? 0 : [3, 2, 1][e.len[s]] || 0), 0);
const brKeys = (e, t)=> e.hand.filter(c=> c[0]==="A" || c==="K" + t).length;
const brLen = (st, lo)=> ({ [st]:[lo, 13] });
const brUp = c=> c && +c[0] < 7 ? (+c[0] + 1) + c[1] : null;
const brLegal = (call, x)=> !!call && (call==="P" || (call==="X" ? x.ok.X : call==="XX" ? x.ok.XX : brIsBid(call) && brRankOf(call) >= x.min));
function brCheap(x, st){ for(let L = 1; L <= 7; L++) if(brRankOf(L + st) >= x.min) return L + st; return null; }
function brQStep(rep, t){ let r = brRankOf(rep) + 1; while(BR_STRAINS[r % 5]===t) r++; return (Math.floor(r / 5) + 1) + BR_STRAINS[r % 5]; }
const brOpenIs = (x, ...cs)=> !!x.open && cs.includes(x.open.call);
const brNat1 = x=> !!x.open && x.open.call[0]==="1" && x.open.call[1]!=="N" && (x.open.call!=="1C" || x.comp);
const brS2 = x=> brOpenIs(x, "2D", "2H", "2S") && !x.comp;
const brPre = x=> !!x.open && x.open.call[0]==="3" && x.open.call[1]!=="N" && !x.comp;
const brB1 = x=> brOpenIs(x, "1C") && x.pard[0].call==="1D";
const brBGen = x=> x.open.call[0]==="1" && x.open.call[1]!=="N" && !brB1(x) && !x.gf && (x.open.call==="1C" || x.pard[0].call[1]!==x.open.call[1]);
const brRkEnd = x=> !!x.rk && (x.rk.st==="asked" || x.rk.st==="qdone");
const brNewSuits = x=> [...BR_SUITS].filter(st=> st!==x.oc && !x.theirs.includes(st)).map(st=> brCheap(x, st)).filter(Boolean);
const brLongest = (e, c, x)=> brNewSuits(x).every(d=> e.len[d[1]] <= e.len[c[1]]);
const brFitLow = (e, x)=> !!x.oc && e.len[x.oc] >= 3 && brSup(e, x.oc) <= 9;
const brNewG = x=> [...BR_SUITS].filter(st=> x.me.len[st] < 4 && x.ps.len[st] < 4 && !x.theirs.includes(st)).map(st=> brCheap(x, st)).filter(c=> c && c[0] <= "3");
function brShown(a, s){
  const o = { lo:0, len:{ S:0, H:0, D:0, C:0 } };
  a.forEach((e, i)=>{
    if(e.s!==s) return;
    const sh = brExplain(a, i).shows;
    o.lo = Math.max(o.lo, (sh.tp || sh.hcp || sh.sp || [0])[0]);
    for(const st in sh.len || {}) o.len[st] = Math.max(o.len[st], sh.len[st][0]);
  });
  return o;
}
function brCtx(a, s){
  const side = s & 1, p = (s + 2) % 4, ok = brCalls(a, s), bids = a.filter(e=> brIsBid(e.call)), open = bids[0] || null, last = bids.at(-1) || null;
  const ob = bids.filter(e=> (e.s & 1)===side);
  const x = { a, s, p, side, ok, min:ok.min, open, last, role:"later", mine:ob.filter(e=> e.s===s), pard:ob.filter(e=> e.s===p),
    me:brShown(a, s), ps:brShown(a, p), theirs:bids.filter(e=> (e.s & 1)!==side).map(e=> e.call[1]), ours:!!last && (last.s & 1)===side };
  x.comp = !!open && a.slice(a.indexOf(open) + 1).some(e=> (e.s & 1)!==(open.s & 1) && e.call!=="P");
  if(!open) x.role = "open";
  else if(open.s===p && !x.mine.length && x.pard.length===1) x.role = "resp";
  else if(open.s===s && x.mine.length===1 && x.pard.length===1 && !x.comp) x.role = "rebid";
  else if((open.s & 1)!==side && !ob.length) x.role = "over";
  x.oc = open && !["1C", "2C"].includes(open.call) && open.call[1]!=="N" ? open.call[1] : null;
  x.game = x.ours && +last.call[0] >= BR_GAME[last.call[1]];
  x.gf = a.some((e, i)=> (e.s & 1)===side && brIsBid(e.call) && !!(brExplain(a, i).rule || {}).gf);
  const pl = a.findLastIndex(e=> e.s===p && brIsBid(e.call));
  x.force = pl >= 0 && a[pl]===last && !!(brExplain(a, pl).rule || {}).force;
  x.must = x.force || (x.gf && x.ours && !x.game);
  x.trump = ob.map(e=> e.call[1]).reverse().find(st=> st!=="N" && x.me.len[st] + x.ps.len[st] >= 8) || null;
  x.rk = brRk(x);
  return x;
}
function brRk(x){
  const a = x.a, i = a.findLastIndex(e=> e.call==="4N" && (e.s & 1)===x.side);
  if(i < 0 || (brExplain(a, i).rule || {}).id!=="rk-ask") return null;
  const t = brExplain(a, i).shows.t, seq = a.slice(i).filter(e=> e.call!=="P"), asker = a[i].s;
  const rep = seq[1] && seq[1].call, qs = BR_KC[rep] ? brQStep(rep, t) : null, q3 = seq[3] && seq[3].call, minor = rep==="5C" || rep==="5D";
  let st = "done";
  if(seq.some(e=> (e.s & 1)!==x.side)) st = "off";
  else if(seq.length===1 && asker===x.p) st = "reply";
  else if(seq.length===2 && asker===x.s && qs) st = "asked";
  else if(seq.length===3 && asker===x.p && minor && seq[2].call===qs) st = "qreply";
  else if(seq.length===4 && asker===x.s && minor && seq[2].call===qs) st = "qdone";
  return { st, t, rep, qs, queen:rep==="5S" || q3==="5N" ? true : rep==="5H" || q3 ? false : null };
}
function brMissing(e, x){
  const k = brKeys(e, x.rk.t), v = (BR_KC[x.rk.rep] || [0]).filter(n=> n + k <= 5);
  return 5 - k - (v.length ? Math.min(...v) : 0);
}
function brDown(e, x){
  const st = x.last.call[1], need = +x.last.call[0] + 6;
  return need - 13 + (e.hcp + x.ps.lo) / 3.3 + (st==="N" ? 0 : Math.max(0, e.len[st] - 3));
}
function brFits(e, sh){
  const In = (v, r)=> !r || (v >= r[0] && v <= r[1]);
  if(!In(e.hcp, sh.hcp) || !In(e.tp, sh.tp) || (sh.sp && !In(brSup(e, sh.t), sh.sp))) return false;
  for(const st in sh.len || {}) if(!In(e.len[st], sh.len[st])) return false;
  if(sh.best && e.best!==sh.best) return false;
  if(sh.clear===false && e.clear) return false;
  if(sh.short && !Object.values(e.len).some(n=> n <= 1)) return false;
  if(sh.kc && !sh.kc.includes(brKeys(e, sh.t))) return false;
  return sh.q===undefined || e.hand.includes("Q" + sh.t)===sh.q;
}
function brSuitToShow(e, x){
  return BR_RULES.filter(r=> r.id==="g-six" || r.id==="g-new").some(r=> brCallsOf(r, x).some(c=> brLegal(c, x) && brFits(e, r.shows(c, x)) && (!r.test || r.test(e, c, x))));
}
const BR_RULES = [
  { id:"rk-reply", when:x=> x.rk && x.rk.st==="reply", calls:["5C", "5D", "5H", "5S"], shows:(c, x)=> ({ t:x.rk.t, kc:BR_KC[c], q:c==="5H" ? false : c==="5S" ? true : undefined }), say:"Key cards", alert:"Reply to key-card 4NT" },
  { id:"rk-qr", when:x=> x.rk && x.rk.st==="qreply", calls:x=> [brCheap(x, x.rk.t), "5N"], shows:(c, x)=> ({ t:x.rk.t, q:c==="5N" }), say:"Trump queen", alert:"Reply to the queen ask" },
  { id:"rk-q", when:x=> x.rk && x.rk.st==="asked" && x.rk.queen===null, calls:x=> [x.rk.qs], shows:(c, x)=> ({ t:x.rk.t }), test:(e, c, x)=> brMissing(e, x)===0, say:"Queen ask", note:"No key card is missing", alert:"Asks for the trump queen" },
  { id:"rk-7", when:brRkEnd, calls:x=> ["7" + x.rk.t], shows:(c, x)=> ({ t:x.rk.t, sp:[Math.max(0, 37 - x.ps.lo), 99] }), test:(e, c, x)=> brMissing(e, x)===0 && x.rk.queen===true, say:"Grand slam", note:"All five key cards and the trump queen" },
  { id:"rk-6", when:brRkEnd, calls:x=> ["6" + x.rk.t], shows:(c, x)=> ({ t:x.rk.t }), test:(e, c, x)=> brMissing(e, x) <= 1 || (x.rk.rep[1]!==x.rk.t && (brCheap(x, x.rk.t) || "7")[0]==="6"), say:"Small slam", note:"At most one key card missing" },
  { id:"rk-5", when:brRkEnd, calls:x=> [x.rk.rep[1]===x.rk.t ? "P" : brCheap(x, x.rk.t)], shows:(c, x)=> ({ t:x.rk.t }), say:"Stop", note:"Two key cards are missing" },
  { id:"x-pen", when:x=> !!x.last && x.ok.X && +x.last.call[0] >= 2 && !brExplain(x.a, x.a.indexOf(x.last)).alert, calls:["X"], shows:()=> ({ hcp:[10, 99] }), test:(e, c, x)=> brDown(e, x) >= 3, say:"Penalty double", note:"Expects them to go two or more down" },
  { id:"o-2n", role:"open", calls:["2N"], shows:()=> ({ hcp:[21, 23] }), test:e=> e.hcp <= 22 || e.flat, say:"Big no trump opening", note:"23 only with 4-3-3-3" },
  { id:"o-2c", role:"open", calls:["2C"], shows:()=> ({ tp:[23, 99] }), say:"Strongest opening", note:"Forcing to game", alert:"Artificial: 23+ points, nothing about clubs", gf:true },
  { id:"o-1n", role:"open", calls:["1N"], shows:()=> ({ hcp:[17, 20], clear:false }), say:"Strong no trump" },
  { id:"o-2s", role:"open", calls:["2D", "2H", "2S"], shows:c=> ({ tp:[17, 22], len:brLen(c[1], 5), best:c[1] }), say:"Strong two", note:"Forcing for one round" },
  { id:"o-pre", role:"open", calls:["3C", "3D", "3H", "3S"], shows:c=> ({ hcp:[7, 11], len:brLen(c[1], 7) }), say:"Pre-empt" },
  { id:"o-1s", role:"open", calls:["1D", "1H", "1S"], shows:c=> ({ tp:[12, 16], len:brLen(c[1], 5), best:c[1] }), say:"Opening" },
  { id:"o-1c", role:"open", calls:["1C"], shows:()=> ({ tp:[12, 22] }), test:e=> e.tp <= 16 ? !e.clear || e.best==="C" : e.clear && e.best==="C", say:"Phony club", note:"No five-card suit, or long clubs; 17+ only with long clubs", alert:"Artificial: may be short in clubs" },
  { id:"o-p", role:"open", calls:["P"], shows:()=> ({ tp:[0, 11] }), say:"No opening" },
  { id:"r1c-2n", role:"resp", when:x=> brOpenIs(x, "1C") && !x.comp, calls:["2N"], shows:()=> ({ tp:[12, 99], clear:false }), say:"Strong jump reply", note:"Forcing to game", gf:true },
  { id:"r1c-jump", role:"resp", when:x=> brOpenIs(x, "1C") && !x.comp, calls:["2H", "2S", "3C", "3D"], shows:c=> ({ tp:[12, 99], len:brLen(c[1], 5), best:c[1] }), say:"Strong jump reply", note:"Forcing to game", gf:true },
  { id:"r1c-1n", role:"resp", when:x=> brOpenIs(x, "1C") && !x.comp, calls:["1N"], shows:()=> ({ tp:[9, 11], clear:false }), say:"Reply to the phony club" },
  { id:"r1c-suit", role:"resp", when:x=> brOpenIs(x, "1C") && !x.comp, calls:["1H", "1S", "2C", "2D"], shows:c=> ({ tp:[5, 11], len:brLen(c[1], 4), best:c[1] }), say:"Reply to the phony club", note:"The longest suit, which may have only four cards" },
  { id:"r1c-1d", role:"resp", when:x=> brOpenIs(x, "1C") && !x.comp, calls:["1D"], shows:()=> ({ tp:[0, 4] }), say:"Weak reply", alert:"Artificial: under 5 points, nothing about diamonds" },
  { id:"r-jraise", role:"resp", when:x=> brNat1(x) && x.oc, calls:x=> [brUp(brCheap(x, x.oc))], shows:(c, x)=> ({ sp:[12, 99], t:x.oc, len:brLen(x.oc, 3) }), say:"Strong raise", note:"Forcing to game", gf:true },
  { id:"r-jump", role:"resp", when:brNat1, calls:x=> [...BR_SUITS].filter(st=> st!==x.oc).map(st=> brUp(brCheap(x, st))), shows:c=> ({ tp:[12, 99], len:brLen(c[1], 5), best:c[1] }), say:"Strong jump in a new suit", note:"Forcing to game", gf:true },
  { id:"r-2n", role:"resp", when:brNat1, calls:x=> [brUp(brCheap(x, "N"))], shows:()=> ({ tp:[12, 99], clear:false }), say:"Strong jump in no trumps", note:"Forcing to game", gf:true },
  { id:"r-game", role:"resp", when:x=> brNat1(x) && !x.comp && (x.oc==="H" || x.oc==="S"), calls:x=> ["4" + x.oc], shows:(c, x)=> ({ sp:[5, 11], t:x.oc, len:brLen(x.oc, 5), short:true }), say:"Raise to game", note:"To play, on shape" },
  { id:"r-new1", role:"resp", when:brNat1, calls:x=> brNewSuits(x).filter(c=> c[0]==="1"), shows:c=> ({ tp:[5, 11], len:brLen(c[1], 4) }), test:(e, c, x)=> (e.tp >= 7 || e.len[c[1]] >= 5) && brLongest(e, c, x) && !brFitLow(e, x), say:"New suit", note:"5–6 points only with five cards; forcing for one round", force:true },
  { id:"r-new2", role:"resp", when:brNat1, calls:x=> brNewSuits(x).filter(c=> c[0]==="2"), shows:c=> ({ tp:[10, 11], len:brLen(c[1], 4) }), test:(e, c, x)=> brLongest(e, c, x) && !brFitLow(e, x), say:"New suit at the two level", note:"Forcing for one round", force:true },
  { id:"r-raise", role:"resp", when:x=> brNat1(x) && x.oc, calls:x=> [brCheap(x, x.oc)], shows:(c, x)=> ({ sp:[5, 11], t:x.oc, len:brLen(x.oc, 3) }), say:"Raise", note:"With 10–11, responder bids a new suit first when it can" },
  { id:"r-1n", role:"resp", when:x=> brNat1(x) && brCheap(x, "N")==="1N", calls:["1N"], shows:(c, x)=> ({ tp:[7, 11], len:x.oc ? { [x.oc]:[0, 2] } : {} }), say:"No trump reply", note:"No fit; usually 7–9" },
  { id:"r-p", role:"resp", when:brNat1, calls:["P"], shows:(c, x)=> ({ tp:[0, x.comp ? 11 : 6] }), say:"No bid" },
  { id:"r1n-maj", role:"resp", when:x=> brOpenIs(x, "1N") && !x.comp, calls:["2H", "2S", "3H", "3S"], shows:c=> ({ tp:c[0]==="2" ? [5, 7] : [8, 99], len:brLen(c[1], 5) }), say:"Five-card major", note:"The two level under 8 points, the three level with 8+" },
  { id:"r1n-2n", role:"resp", when:x=> brOpenIs(x, "1N") && !x.comp, calls:["2N"], shows:()=> ({ tp:[5, 7] }), say:"Invitation" },
  { id:"r1n-3n", role:"resp", when:x=> brOpenIs(x, "1N") && !x.comp, calls:["3N"], shows:()=> ({ tp:[8, 99] }), say:"Game" },
  { id:"r1n-p", role:"resp", when:x=> brOpenIs(x, "1N") && !x.comp, calls:["P"], shows:()=> ({ tp:[0, 4] }), say:"No bid" },
  { id:"r2-2n", role:"resp", when:brS2, calls:["2N"], shows:()=> ({ tp:[0, 5] }), say:"Weak reply", note:"The strong two forces one reply" },
  { id:"r2-raise", role:"resp", when:brS2, calls:x=> [brCheap(x, x.oc)], shows:(c, x)=> ({ sp:[6, 99], t:x.oc, len:brLen(x.oc, 3) }), say:"Raise" },
  { id:"r2-new", role:"resp", when:brS2, calls:x=> [...BR_SUITS].filter(st=> st!==x.oc).map(st=> brCheap(x, st)), shows:c=> ({ tp:[6, 99], len:brLen(c[1], 5) }), say:"New suit" },
  { id:"r2-3n", role:"resp", when:brS2, calls:["3N"], shows:()=> ({ tp:[6, 99] }), say:"No fit" },
  { id:"r2c-2d", role:"resp", when:x=> brOpenIs(x, "2C") && !x.comp, calls:["2D"], shows:()=> ({ tp:[0, 7] }), say:"Weak reply", alert:"Artificial: under 8 points, nothing about diamonds" },
  { id:"r2c-suit", role:"resp", when:x=> brOpenIs(x, "2C") && !x.comp, calls:["2H", "2S", "3C", "3D"], shows:c=> ({ tp:[8, 99], len:brLen(c[1], 5), best:c[1] }), say:"Positive reply" },
  { id:"r2c-2n", role:"resp", when:x=> brOpenIs(x, "2C") && !x.comp, calls:["2N"], shows:()=> ({ tp:[8, 99], clear:false }), say:"Positive reply" },
  { id:"r2n-3n", role:"resp", when:x=> brOpenIs(x, "2N") && !x.comp, calls:["3N"], shows:()=> ({ tp:[4, 99] }), say:"Game" },
  { id:"r2n-p", role:"resp", when:x=> brOpenIs(x, "2N") && !x.comp, calls:["P"], shows:()=> ({ tp:[0, 3] }), say:"No bid" },
  { id:"rp-game", role:"resp", when:brPre, calls:x=> [BR_GAME[x.oc] + x.oc], shows:(c, x)=> ({ tp:[15, 99], len:brLen(x.oc, 3) }), say:"Raise to game" },
  { id:"rp-p", role:"resp", when:brPre, calls:["P"], shows:()=> ({}), say:"No bid" },
  { id:"b-3c", role:"rebid", when:brB1, calls:["3C"], shows:()=> ({ tp:[17, 22], len:brLen("C", 5) }), say:"Strong clubs" },
  { id:"b-maj", role:"rebid", when:brB1, calls:["1H", "1S"], shows:c=> ({ len:brLen(c[1], 4) }), say:"Four-card major" },
  { id:"b-2c", role:"rebid", when:brB1, calls:["2C"], shows:()=> ({ len:brLen("C", 5) }), say:"Clubs" },
  { id:"b-1n", role:"rebid", when:brB1, calls:["1N"], shows:()=> ({}), say:"Rebid", note:"No four-card major and no long clubs" },
  { id:"b-raise", role:"rebid", when:brBGen, calls:x=>{ const st = x.pard[0].call[1]; return st!=="N" && st!==x.open.call[1] && x.ps.len[st] >= 4 ? [brCheap(x, st)] : []; }, shows:c=> ({ len:brLen(c[1], 4) }), say:"Raise" },
  { id:"b-six", role:"rebid", when:brBGen, calls:x=> [brCheap(x, x.open.call[1])], shows:(c, x)=> ({ len:brLen(c[1], x.open.call==="1C" ? 5 : 6) }), say:"Rebid the suit" },
  { id:"b-nt", role:"rebid", when:x=> brBGen(x) && x.pard[0].call[1]!=="N", calls:x=> [brCheap(x, "N")].filter(c=> c && c[0] <= "2"), shows:()=> ({}), say:"No trumps", note:"No fit and no long suit to rebid" },
  { id:"ov-suit", role:"over", calls:x=> [...BR_SUITS].filter(st=> !x.theirs.includes(st)).map(st=> brCheap(x, st)), shows:c=> ({ tp:[c[0] >= "3" ? 15 : 12, 99], len:brLen(c[1], c[0]==="1" ? 4 : c[0]==="2" ? 5 : 6), best:c[1] }), say:"Overcall", note:"Natural: the strongest suit" },
  { id:"ov-p", role:"over", calls:["P"], shows:()=> ({}), say:"No bid" },
  { id:"rk-ask", when:x=> x.trump && !x.rk, calls:["4N"], shows:(c, x)=> ({ sp:[Math.max(0, 33 - x.ps.lo), 99], t:x.trump }), say:"Roman Key Card Blackwood", note:"Key cards are the four aces and the trump king", alert:"Asks for key cards" },
  { id:"g-game", when:x=> !x.game, calls:["4S", "4H", "3N", "5D", "5C"], shows:(c, x)=>{ const lo = x.gf ? 0 : Math.max(0, 25 - x.ps.lo); return c[1]==="N" ? { tp:[lo, 99] } : { sp:[lo, 99], t:c[1], len:brLen(c[1], Math.max(0, 8 - x.ps.len[c[1]])) }; }, test:(e, c, x)=> !x.gf || !brSuitToShow(e, x), say:"Game", note:"25+ points together, or forced to game" },
  { id:"g-raise", calls:x=> [...BR_SUITS].filter(st=> x.ps.len[st] >= 4 && x.me.len[st] + x.ps.len[st] < 8).map(st=> brCheap(x, st)).filter(c=> c && c[0] <= "3"), shows:(c, x)=> ({ sp:[Math.max(0, [0, 14, 17, 21][c[0]] - x.ps.lo), 99], t:c[1], len:brLen(c[1], Math.max(3, 8 - x.ps.len[c[1]])) }), say:"Raise" },
  { id:"g-six", calls:x=> [...BR_SUITS].filter(st=> x.me.len[st] >= 4 && x.ps.len[st] < 3).map(st=> brCheap(x, st)).filter(c=> c && c[0] <= "3"), shows:(c, x)=> ({ tp:[x.gf ? 0 : Math.max(0, [0, 0, 0, 21][c[0]] - x.ps.lo), 99], len:brLen(c[1], 6) }), say:"Rebid the suit" },
  { id:"g-new", calls:brNewG, shows:(c, x)=> ({ tp:[x.gf ? 0 : Math.max(0, [0, 18, 22, 25][c[0]] - x.ps.lo), 99], len:brLen(c[1], 5) }), test:(e, c, x)=> brNewG(x).every(d=> e.len[d[1]] <= e.len[c[1]]), say:"New suit" },
  { id:"g-nt", calls:x=> [brCheap(x, "N")].filter(c=> c && c[0] <= "2"), shows:(c, x)=> x.must ? {} : { tp:[Math.max(0, (c[0]==="1" ? 19 : 23) - x.ps.lo), 99] }, say:"No trumps" },
  { id:"g-p", when:x=> !x.must, calls:["P"], shows:()=> ({}), say:"No bid" }
];
const brWhen = (r, x)=> (!r.role || r.role===x.role) && (!r.when || !!r.when(x));
const brCallsOf = (r, x)=> (typeof r.calls==="function" ? r.calls(x) : r.calls).filter(Boolean);
function brOwner(call, x){ return BR_RULES.find(r=> brWhen(r, x) && brCallsOf(r, x).includes(call)) || null; }
const brMemo = new Map();
function brExplain(a, i){
  const key = a[0].s + ":" + a.slice(0, i + 1).map(e=> e.call).join(" ");
  if(brMemo.has(key)) return brMemo.get(key);
  const call = a[i].call, x = brCtx(a.slice(0, i), a[i].s), rule = brOwner(call, x);
  const out = { call, rule, shows:rule ? rule.shows(call, x) : brIsBid(call) && call[1]!=="N" ? { len:brLen(call[1], 4) } : {}, alert:rule && rule.alert || "" };
  if(brMemo.size > 4000) brMemo.clear();
  brMemo.set(key, out);
  return out;
}
function brBook(a, s, hand){
  const x = brCtx(a, s), e = brEval(hand);
  for(const r of BR_RULES){
    if(!brWhen(r, x)) continue;
    for(const call of brCallsOf(r, x)){
      if(!brLegal(call, x) || brOwner(call, x)!==r) continue;
      const shows = r.shows(call, x);
      if(brFits(e, shows) && (!r.test || r.test(e, call, x))) return { call, rule:r, shows };
    }
  }
  return { call:"P", rule:null, shows:{} };
}
function brShowsHTML(sh){
  const pts = (r, w)=> !r || (r[0] <= 0 && r[1] >= 99) ? "" : r[1] >= 99 ? `${r[0]}+ ${w}` : r[0] <= 0 ? `under ${r[1] + 1} ${w}` : r[0]===r[1] ? `${r[0]} ${w}` : `${r[0]}–${r[1]} ${w}`;
  const out = [pts(sh.hcp, "high-card points"), pts(sh.tp, "points"), pts(sh.sp, "points counting shortness")];
  for(const st in sh.len || {}){ const [lo, hi] = sh.len[st]; if(lo > 0 || hi < 13) out.push(`${hi >= 13 ? `${lo}+` : lo <= 0 ? `at most ${hi}` : `${lo}–${hi}`} ${brStrainHTML(st)}`); }
  if(sh.best) out.push(`${brStrainHTML(sh.best)} the longest suit`);
  if(sh.clear===false) out.push("no five-card suit");
  if(sh.short) out.push("a singleton or void");
  if(sh.kc) out.push(`${sh.kc.filter(n=> n < 5).join(" or ")} key card${sh.kc.length===1 && sh.kc[0]===1 ? "" : "s"}`);
  if(sh.q!==undefined) out.push(sh.q ? "the trump queen" : "no trump queen");
  return out.filter(Boolean).join(", ");
}
function brWhyHTML(ex){
  const r = ex.rule, sh = brShowsHTML(ex.shows);
  if(!r) return ex.call==="P" ? "No bid." : ex.call==="X" ? "Double, for penalties." : ex.call==="XX" ? "Redouble: expects to make it doubled." : `Not in the house system here; read as natural${sh ? `: ${sh}` : ""}.`;
  return `${r.say}${sh ? `: ${sh}` : ""}.${r.note ? ` ${r.note}.` : ""}`;
}
function brTrickPts(level, strain, dbl){
  return (level * (strain==="C" || strain==="D" ? 20 : 30) + (strain==="N" ? 10 : 0)) * (dbl===2 ? 4 : dbl===1 ? 2 : 1);
}
function brUnder(down, vul, dbl){
  if(!dbl) return down * (vul ? 100 : 50);
  let p = 0;
  for(let i=1;i<=down;i++) p += i===1 ? (vul ? 200 : 100) : vul || i > 3 ? 300 : 200;
  return p * dbl;
}
function brParts(c, tricks, vul){
  const need = c.level + 6;
  if(tricks < need) return { made:false, below:0, over:0, insult:0, slam:0, under:brUnder(need - tricks, vul, c.dbl) };
  const over = tricks - need;
  return { made:true, below:brTrickPts(c.level, c.strain, c.dbl), under:0, insult:50 * c.dbl,
    over:over * (c.dbl ? (vul ? 200 : 100) * c.dbl : c.strain==="C" || c.strain==="D" ? 20 : 30),
    slam:c.level===7 ? (vul ? 1500 : 1000) : c.level===6 ? (vul ? 750 : 500) : 0 };
}
function brDealScore(c, tricks, vul){
  if(!c) return 0;
  const p = brParts(c, tricks, vul);
  return p.made ? p.below + p.over + p.insult + p.slam + (p.below >= 100 ? (vul ? 500 : 300) : 50) : -p.under;
}
function brHonours(hands, strain){
  const out = [0, 0];
  hands.forEach((h, seat)=>{
    const k = h.filter(c=> strain==="N" ? c[0]==="A" : c[1]===strain && "AKQJT".includes(c[0])).length;
    out[seat & 1] += strain==="N" ? (k===4 ? 150 : 0) : k===5 ? 150 : k===4 ? 100 : 0;
  });
  return out;
}
function brChicagoVul(k, dealer){ return k===0 ? [false, false] : k===3 ? [true, true] : [(dealer & 1)===0, (dealer & 1)===1]; }
function brVul(s, dealer){ return s.form==="chicago" ? brChicagoVul(s.played, dealer) : s.games.map(g=> g > 0); }
function brSheet(deals, form){
  const s = { form, above:[0, 0], below:[0, 0], part:[0, 0], games:[0, 0], rows:[], played:0, done:false, winner:null };
  for(const d of deals){
    if(s.done) break;
    if(!d.c){ s.rows.push({ dealer:d.dealer, passed:true }); continue; }
    const side = d.c.by & 1, opp = 1 - side, vul = brVul(s, d.dealer), last = form==="chicago" && s.played===3;
    const p = brParts(d.c, d.tricks, vul[side]), hon = d.hands ? brHonours(d.hands, d.c.strain) : (d.hon || [0, 0]).map(x=> d.c.strain==="N" && x!==150 ? 0 : x);
    const row = { dealer:d.dealer, side, vul, made:p.made, game:false, below:[0, 0], above:hon.slice() };
    if(p.made){
      row.below[side] = p.below;
      row.above[side] += p.over + p.insult + p.slam;
      s.part[side] += p.below;
      if(s.part[side] >= 100){
        row.game = true; s.games[side]++; s.part = [0, 0];
        if(form==="chicago") row.above[side] += vul[side] ? 500 : 300;
        else if(s.games[side]===2) row.above[side] += s.games[opp] ? 500 : 700;
      } else if(last) row.above[side] += 100;
    } else row.above[opp] += p.under;
    for(const i of [0, 1]){ s.above[i] += row.above[i]; s.below[i] += row.below[i]; }
    s.rows.push(row);
    s.played++;
    s.done = form==="chicago" ? s.played===4 : s.games[side]===2;
  }
  s.total = [s.above[0] + s.below[0], s.above[1] + s.below[1]];
  if(s.done && s.total[0]!==s.total[1]) s.winner = s.total[0] > s.total[1] ? 0 : 1;
  return s;
}
const OL_RANKS = "23456789TJQKA";
const olRank = c=> OL_RANKS.indexOf(c[0]);
const BS = "SHDC";
function prDeck(){
  const d = []; for(const s of BS) for(const r of OL_RANKS) d.push(r+s);
  const rnd = new Uint32Array(d.length); crypto.getRandomValues(rnd);
  for(let i=d.length-1;i>0;i--){ const j = rnd[i] % (i+1); [d[i],d[j]] = [d[j],d[i]]; }
  return d;
}
function prMs(P){ const t = Date.now(), ms = t - (P.turnAt || t); P.turnAt = t; return ms; }
function olTop(trick, tr){
  let w = null;
  for(const e of trick || []) if(!w || (e.c[1]===w.c[1] ? olRank(e.c) > olRank(w.c) : e.c[1]===tr)) w = e;
  return w;
}
function brNew(form, players, best, always){
  const B = { bridge:true, form, best:!!best, always:!!always, players:players || BR_NAMES.map(name=> ({ name, bot:null })), deals:[], dealer:Math.floor(Math.random()*4), status:"play", version:1,
    phase:"auction", turn:0, trick:[], trickNo:0, lastTrick:null, cur:null, note:null, timer:null };
  brDeal(B);
  return B;
}
function brDeal(B, fix){
  const dealer = B.dealer, deck = fix || prDeck(), hands = [[], [], [], []];
  for(let i=0;i<52;i++) hands[(dealer + 1 + i) % 4].push(deck[i]);
  if(B.best && !fix){ const hp = hands.map(h=> brEval(h).hcp), top = hp.indexOf(Math.max(...hp)); [hands[2], hands[top]] = [hands[top], hands[2]]; }
  B.cur = { dealer, vul:brVul(brSheet(B.deals, B.form), dealer), deck, hands, dealt:hands.map(h=> h.slice()), auction:[], contract:null,
    declarer:null, dummy:null, lead:null, plays:[], tricks:[0, 0], dealtAt:new Date().toISOString() };
  Object.assign(B, { phase:"auction", turn:dealer, trick:[], trickNo:0, turnAt:Date.now() });
}
function brCall(B, s, call){
  if(B.status!=="play" || B.phase!=="auction" || B.turn!==s) throw new Error("Not your turn.");
  const c = B.cur, ok = brCalls(c.auction, s);
  if(!(call==="P" || (call==="X" && ok.X) || (call==="XX" && ok.XX) || (brIsBid(call) && brRankOf(call) >= ok.min))) throw new Error("That call isn't allowed now.");
  c.auction.push({ s, call, ms:prMs(B) });
  const a = c.auction, last = brLastBid(a), passes = a.length - 1 - a.findLastIndex(e=> e.call!=="P");
  if(!last && a.length===4){
    B.note = `Passed out. ${BR_NAMES[B.form==="chicago" ? c.dealer : (c.dealer + 1) % 4]} deals.`;
    brEnd(B);
  } else if(last && passes===3){
    const strain = last.call[1], side = last.s & 1, dbl = a.slice(a.indexOf(last) + 1).filter(e=> e.call!=="P").length;
    let by = a.find(e=> (e.s & 1)===side && brIsBid(e.call) && e.call[1]===strain).s;
    if(B.always && by===0 && !B.players[2].bot){ [c.hands[0], c.hands[2]] = [c.hands[2], c.hands[0]]; [c.dealt[0], c.dealt[2]] = [c.dealt[2], c.dealt[0]]; by = 2; c.swap = true; }
    Object.assign(c, { contract:{ level:+last.call[0], strain, dbl, by }, declarer:by, dummy:(by + 2) % 4, lead:(by + 1) % 4 });
    B.phase = "play"; B.turn = c.lead;
    if(B.course!=null && BR_COURSE[B.course].auc) brEnd(B);
  } else B.turn = (s + 1) % 4;
  B.version++;
}
function brPlay(B, s, card){
  if(B.status!=="play" || B.phase!=="play" || B.turn!==s) throw new Error("Not your turn.");
  const c = B.cur, h = c.hands[s], i = h.indexOf(card);
  if(i < 0) throw new Error("That card isn't in that hand.");
  if(B.trick.length){ const led = B.trick[0].c[1]; if(card[1]!==led && h.some(x=> x[1]===led)) throw new Error("Follow suit."); }
  h.splice(i, 1);
  B.trick.push({ s, c:card, ms:prMs(B) });
  if(B.trick.length===4){
    const w = olTop(B.trick, c.contract.strain);
    c.tricks[w.s & 1]++;
    c.plays.push({ lead:B.trick[0].s, win:w.s, cards:B.trick });
    B.lastTrick = { r:B.deals.length, no:B.trickNo, win:w.s, cards:B.trick };
    B.trick = []; B.trickNo++; B.turn = w.s;
    if(B.trickNo===13 || (B.course!=null && B.trickNo===BR_COURSE[B.course].stop)) brEnd(B);
  } else B.turn = (s + 1) % 4;
  B.version++;
}
function brEnd(B){
  const c = B.cur, k = c.contract;
  B.deals.push({ dealer:c.dealer, vul:c.vul, c:k, tricks:k ? c.tricks[k.by & 1] : 0, hands:c.dealt, auction:c.auction, plays:c.plays,
    declarer:c.declarer, lead:c.lead, dealtAt:c.dealtAt, endedAt:new Date().toISOString() });
  if(B.course!=null || brSheet(B.deals, B.form).done){ B.status = "done"; B.phase = null; B.turn = null; return; }
  if(k || B.form!=="chicago") B.dealer = (B.dealer + 1) % 4;
  brDeal(B);
}
const BR_BOT = { easy:{ slip:0.12 }, medium:{ samples:16 }, hard:{ samples:40, weigh:true, dd:4 } };
function brKnow(B, s){
  const c = B.cur, act = s===c.dummy ? c.declarer : s, open = B.trick.length || B.trickNo, voids = [0, 0, 0, 0], by = [[], [], [], []];
  for(const tk of [...c.plays.map(p=> p.cards), B.trick]) for(const e of tk){ by[e.s].push(e.c); if(e.c[1]!==tk[0].c[1]) voids[e.s] |= 1 << BS.indexOf(tk[0].c[1]); }
  const hands = [0, 1, 2, 3].map(x=> x===s || (act===c.declarer && (x===c.declarer || x===c.dummy)) || (open && x===c.dummy) ? c.hands[x].slice() : null);
  return { s, act, swap:!!c.swap, hand:hands[s], mate:act===c.declarer ? hands[s===c.dummy ? c.declarer : c.dummy] : null, hands, counts:c.hands.map(h=> h.length), voids, by,
    k:c.contract, declarer:c.declarer, dummy:c.dummy, vul:c.vul[c.contract.by & 1], won:c.tricks.slice(), auction:c.auction.slice(), trick:B.trick.slice(),
    played:c.plays.flatMap(p=> p.cards.map(e=> e.c)).concat(B.trick.map(e=> e.c)) };
}
function brPolicy(k){
  const t = k.k.strain==="N" ? null : k.k.strain, h = k.hand, tr = k.trick, led = tr.length ? tr[0].c[1] : null, side = k.s & 1;
  const legal = led && h.some(c=> c[1]===led) ? h.filter(c=> c[1]===led) : h.slice();
  if(legal.length===1) return legal[0];
  const ours = new Set([...h, ...(k.mate || [])]), gone = new Set(k.played), by = s=> h.filter(c=> c[1]===s);
  const pw = c=> olRank(c) + (c[1]===t ? 13 : 0);
  const low = cs=> cs.reduce((a, c)=> pw(c) < pw(a) ? c : a), high = cs=> cs.reduce((a, c)=> pw(c) > pw(a) ? c : a);
  const shed = cs=>{ const x = cs.filter(c=> c[1]!==t); return low(x.length ? x : cs); };
  const top = c=> [...OL_RANKS.slice(olRank(c) + 1)].every(r=> gone.has(r + c[1]) || ours.has(r + c[1]));
  if(led){
    const win = olTop(tr, t), wins = legal.filter(c=> c[1]===win.c[1] ? olRank(c) > olRank(win.c) : c[1]===t);
    if((win.s & 1)===side || !wins.length) return shed(legal);
    if(legal[0][1]!==led || tr.length===3) return low(wins);
    if(tr.length===1) return shed(legal);
    const sure = wins.filter(top);
    return sure.length ? low(sure) : high(wins);
  }
  if(k.act===k.declarer){
    const mine = t ? by(t) : [];
    if(mine.length && 13 - [...gone, ...ours].filter(c=> c[1]===t).length > 0){ const tops = mine.filter(top); return tops.length ? high(tops) : low(mine); }
    const cash = h.filter(c=> c[1]!==t && top(c));
    if(cash.length) return high(cash);
    const len = s=> by(s).length + (k.mate || []).filter(c=> c[1]===s).length, suits = [..."SHDC"].filter(s=> s!==t && by(s).length);
    return suits.length ? low(by(suits.reduce((a, s)=> len(s) > len(a) ? s : a))) : low(h);
  }
  const cash = h.filter(c=> c[1]!==t && top(c));
  if(cash.length) return high(cash);
  const p = (k.s + 2) % 4, pb = k.auction.filter((e, i)=> e.s===p && brIsBid(e.call) && e.call[1]!=="N" && !brExplain(k.auction, i).alert && by(e.call[1]).length).map(e=> e.call[1]).at(-1);
  if(pb){ const cs = by(pb); return cs.length <= 2 ? high(cs) : low(cs); }
  const nonT = [..."SHDC"].filter(s=> s!==t && by(s).length);
  for(const s of nonT){ const cs = by(s).sort((a, b)=> olRank(b) - olRank(a)); if(cs.length >= 2 && olRank(cs[0]) >= 9 && olRank(cs[0]) - olRank(cs[1])===1) return cs[0]; }
  if(t && by(t).length){ const single = nonT.find(s=> by(s).length===1); if(single) return by(single)[0]; }
  const pool = nonT.length ? nonT : [..."SHDC"].filter(s=> by(s).length);
  return low(by(pool.reduce((a, s)=> by(s).length > by(a).length ? s : a)));
}
function brBotCall(B, s){
  const c = B.cur, pick = brBook(c.auction, s, c.hands[s]), app = BR_DBL[(B.players[s].bot || {}).persona] || 0;
  if(app > 0 && pick.call==="P"){
    const x = brCtx(c.auction, s), pen = BR_RULES.find(r=> r.id==="x-pen");
    if(brWhen(pen, x) && brDown(brEval(c.hands[s]), x) >= 3 - app) return "X";
  }
  return pick.call;
}
function brBotCard(B, s){
  const c = B.cur, h = c.hands[s], led = B.trick.length ? B.trick[0].c[1] : null, legal = led && h.some(x=> x[1]===led) ? h.filter(x=> x[1]===led) : h;
  const act = s===c.dummy ? c.declarer : s, cfg = BR_BOT[(B.players[act].bot || {}).level] || BR_BOT.easy;
  if(cfg.samples) return brSearch(B, s, cfg);
  return Math.random() < cfg.slip ? legal[Math.floor(Math.random()*legal.length)] : brPolicy(brKnow(B, s));
}
const BR_DBL = { gambler:1, shark:0.5, hustler:0.5 };
function brSample(k){
  const seen = new Set(k.played.concat(...k.hands.filter(Boolean))), open = [0, 1, 2, 3].filter(x=> !k.hands[x]), pool = [];
  for(let i = 0; i < 52; i++) if(!seen.has(bcStr(i))) pool.push(i);
  const out = bDeal(pool, open.map(x=> k.counts[x]), open.map(x=> k.voids[x]));
  return k.hands.map((h, x)=> h ? h.slice() : out[open.indexOf(x)].map(bcStr));
}
function brWeight(k, hs){
  let w = 1;
  k.auction.forEach((e, i)=>{
    const q = k.swap && !(e.s & 1) ? 2 - e.s : e.s;
    if(k.hands[q]) return;
    const ex = brExplain(k.auction, i);
    if(ex.rule && !brFits(brEval(hs[q].concat(k.by[q])), ex.shows)) w *= 0.15;
  });
  return w;
}
function brRoll(x, first){
  const hs = x.hs.map(h=> h.slice()), played = x.played.slice(), won = x.won.slice();
  let trick = x.trick.slice(), turn = x.turn;
  while(hs[turn].length){
    const act = turn===x.dummy ? x.declarer : turn;
    const c = first || brPolicy({ s:turn, act, hand:hs[turn], mate:act===x.declarer ? hs[turn===x.dummy ? x.declarer : x.dummy] : null, k:x.k, declarer:x.declarer, auction:x.auction, trick, played });
    first = null;
    hs[turn].splice(hs[turn].indexOf(c), 1); trick.push({ s:turn, c }); played.push(c);
    if(trick.length===4){ const w = olTop(trick, x.k.strain).s; won[w & 1]++; trick = []; turn = w; }
    else turn = (turn + 1) % 4;
  }
  return won;
}
function brDD(hs, trick, turn, t, side, a, b){
  const h = hs[turn];
  if(!h.length) return 0;
  const led = trick.length ? trick[0].c[1] : null, f = led ? h.filter(c=> c[1]===led) : [], legal = f.length ? f : h.slice(), max = (turn & 1)===side;
  let best = max ? -1 : 99;
  for(const c of legal){
    const i = h.indexOf(c);
    h.splice(i, 1);
    const tk = trick.concat({ s:turn, c });
    let v;
    if(tk.length===4){ const w = olTop(tk, t).s, me = (w & 1)===side ? 1 : 0; v = me + brDD(hs, [], w, t, side, a - me, b - me); }
    else v = brDD(hs, tk, (turn + 1) % 4, t, side, a, b);
    h.splice(i, 0, c);
    if(max){ if(v > best) best = v; if(best > a) a = best; }
    else { if(v < best) best = v; if(best < b) b = best; }
    if(a >= b) break;
  }
  return best;
}
function brDDAfter(x, c){
  const hs = x.hs.map(h=> h.slice()), side = x.declarer & 1, h = hs[x.turn], t = x.k.strain;
  h.splice(h.indexOf(c), 1);
  const tk = x.trick.concat({ s:x.turn, c });
  if(tk.length < 4) return x.won[side] + brDD(hs, tk, (x.turn + 1) % 4, t, side, -Infinity, Infinity);
  const w = olTop(tk, t).s;
  return x.won[side] + ((w & 1)===side ? 1 : 0) + brDD(hs, [], w, t, side, -Infinity, Infinity);
}
function* brSearchGen(B, s, cfg){
  const k = brKnow(B, s), led = k.trick.length ? k.trick[0].c[1] : null, f = led ? k.hand.filter(c=> c[1]===led) : [], dt = k.k.strain;
  const legal = f.length ? f : led ? k.hand.filter(c=> c[1]===dt || !k.hand.some(d=> d[1]===c[1] && olRank(d) < olRank(c))) : k.hand.slice();
  if(legal.length===1) return legal[0];
  const side = k.declarer & 1, sign = (k.s & 1)===side ? 1 : -1, pol = brPolicy(k), U = legal.map(()=> 0);
  let W = 0;
  for(let i = 0; i < cfg.samples; i++){
    const hs = brSample(k), w = cfg.weigh ? brWeight(k, hs) : 1, x = { hs, trick:k.trick, turn:s, k:k.k, declarer:k.declarer, dummy:k.dummy, auction:k.auction, played:k.played, won:k.won };
    W += w;
    for(let j = 0; j < legal.length; j++){
      U[j] += w * sign * brDealScore(k.k, cfg.dd && k.hand.length <= cfg.dd ? brDDAfter(x, legal[j]) : brRoll(x, legal[j])[side], k.vul);
      yield;
    }
  }
  return legal[bChoose(U.map((u, j)=> u / W + (legal[j]===pol ? 1 : 0)), 0)];
}
function brSearch(B, s, cfg){
  const g = brSearchGen(B, s, cfg);
  let r = g.next();
  while(!r.done) r = g.next();
  return r.value;
}
function bShuffle(a){ for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; }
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
const bcStr = i=> OL_RANKS[i%13] + BS[(i/13)|0];
const bSuit = i=> (i/13)|0;
function bChoose(U, temp){
  let m = 0; U.forEach((u,i)=>{ if(u > U[m]) m = i; });
  if(!(temp > 0)) return m;
  const p = U.map(u=> Math.exp((u - U[m]) / temp)), tot = p.reduce((a,b)=> a+b, 0);
  let r = Math.random()*tot;
  for(let i=0;i<p.length;i++){ r -= p[i]; if(r < 0) return i; }
  return m;
}

function brServerTable(f){
  return { cur:{ hands:f.hands.map((h, i)=> h || Array(f.counts[i]).fill(null)), auction:f.auction || [], contract:f.contract, declarer:f.declarer,
    dummy:f.dummy, plays:f.plays || [], tricks:f.tricks || [0, 0], vul:f.vul || [false, false] }, trick:f.trick || [], trickNo:f.trickNo || 0,
    players:[0, 1, 2, 3].map(i=> ({ bot:i===f.act ? f.bot : null })) };
}
function think(f){
  if(brMemo.size > 5000) brMemo.clear();
  const B = brServerTable(f);
  return f.phase==="auction" ? brBotCall(B, f.me) : brBotCard(B, f.me);
}
function safe(f){
  if(f.phase==="auction") return "P";
  const h = f.hands[f.me] || [], led = f.trick && f.trick.length ? f.trick[0].c[1] : null;
  return h.find(c=> c[1]===led) || h[0];
}
return { think, safe, brNew, brCall, brPlay };
})();
// <<< bridge engine
// >>> cribbage engine: written by tools/cwbot.mjs from index.html; don't edit by hand.
const CRIB = null;
// <<< cribbage engine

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
    const br = f.game==="bridge" || f.game==="cribbage", E = f.game==="bridge" ? BRIDGE : f.game==="cribbage" ? CRIB : { think, safe };
    const send = m=> rpc("cw_ol_bot_move", { p_code:code, p_version:f.version, p_seat:f.me, p_move:m, p_bv:br ? null : BOT_VERSION });
    let move;
    try{ move = E.think(f); }catch(e){ console.warn("Engine failed, playing safe:", e); move = E.safe(f); }
    let moved;
    try{ moved = await send(move); }
    catch(e){
      const s = E.safe(f);
      if(s===move) throw e;
      console.warn("Move refused, playing safe:", e);
      moved = await send(s);
    }
    return reply({ moved, v:BOT_VERSION });
  }catch(e){
    return reply({ error:String(e && e.message || e) }, 500);
  }
});
