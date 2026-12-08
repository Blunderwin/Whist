// People against the models (§17, People fit): reads every finished hand in cw_online_games and prints, for people and for Hard bots, how
// far each bid sits from the fitted bid models (bEst2, bEst3) and how often each play-out rule (bPolicy and its hold, cheap and patient
// flags) picks the card that was played, so a person's bid offset (hoff) and play-out style (hpol) come from data. Reads only. Node 18+.
// node tools/peoplefit.mjs                      every online game, read with the page's own Supabase settings (CONFIG, the public anon key)
// node tools/peoplefit.mjs --file games.json    the same rows from a file
// node tools/peoplefit.mjs --who 1 --min 30     adds a row for each person with 30 or more bids; names stay in the terminal
import { readFileSync } from "node:fs";
import { readPage, grab } from "./labengine.mjs";

const NAMES = ["OL_RANKS", "BS", "bcInt", "bSuit", "bRank", "bBeats", "bPolicy", "bPick", "bEst", "B_EST2", "B_EST3", "bFeat", "bEst2", "bFeat3", "bEst3", "roundScore"];
const STYLES = [["plain", null], ["hold", { hold:true }], ["cheap", { cheap:true }], ["hold+cheap", { hold:true, cheap:true }], ["patient", { patient:true }], ["patient+hold", { patient:true, hold:true }]];
const BANDS = [["1–3 cards", 1, 3], ["4–6 cards", 4, 6], ["7+ cards", 7, 99]];

function opts(){
  const o = { file:"", who:0, min:30 };
  const a = process.argv.slice(2);
  for(let i=0;i<a.length;i+=2){
    const k = a[i].replace(/^--/, "");
    if(!(k in o) || a[i+1]==null) throw new Error("Options: --file FILE --who 1|0 --min N");
    o[k] = k==="file" ? a[i+1] : Number(a[i+1]);
  }
  if(!(o.min >= 1)) throw new Error("--min takes a positive number.");
  return o;
}

// Every row of cw_online_games, 200 at a time, as the page reads it: CONFIG's url and anon key, select only.
async function load(o, html){
  if(o.file) return JSON.parse(readFileSync(o.file, "utf8"));
  const C = new Function(`${grab(html, "CONFIG")}\nreturn CONFIG;`)().supabase, out = [];
  for(let from=0; ; from+=200){
    const res = await fetch(`${C.url.replace(/\/$/, "")}/rest/v1/cw_online_games?select=players,settings,rounds,bots,status&order=started_at.asc&offset=${from}&limit=200`, { headers:{ apikey:C.anonKey, Authorization:`Bearer ${C.anonKey}` } });
    if(!res.ok) throw new Error(`Supabase answered ${res.status}: ${await res.text()}`);
    const rows = await res.json();
    out.push(...rows);
    if(rows.length < 200) return out;
  }
}

const stat = ()=> ({ n:0, s:0, q:0 });
const put = (a, x)=>{ a.n++; a.s += x; a.q += x*x; };
const mean = a=> a.s / a.n;
const half = a=> 1.96 * Math.sqrt(Math.max(0, (a.q - a.s*a.s/a.n) / (a.n - 1)) / a.n);
const sg = x=> (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(2);
const show = a=> a && a.n ? `${sg(mean(a))}${a.n > 1 ? ` ±${half(a).toFixed(2)}` : ""} (${a.n})` : "–";
const pc = (x, y)=> y ? Math.round(100 * x / y) + "%" : "–";
const pm = (x, y)=> y ? `${Math.round(100 * x / y)}% ±${Math.round(196 * Math.sqrt(x / y * (1 - x / y) / y))}` : "–";

async function main(){
  const o = opts(), html = readPage();
  const E = new Function(`${NAMES.map(x=> grab(html, x)).join("\n")}\nreturn { BS, bcInt, bSuit, bRank, bBeats, bPolicy, bEst2, bEst3, roundScore };`)();
  const games = await load(o, html), bid = {}, play = {}, per = {};
  const B = (w, n, key)=> (((bid[w] ||= {})[n] ||= {})[key] ||= { e2:stat(), e3:stat() });
  const band = c=> BANDS.find(b=> c >= b[1] && c <= b[2])[0];
  let G = 0, H = 0;
  for(const g of games){
    const n = Array.isArray(g.players) ? g.players.length : 0, st = g.settings || {}, bots = g.bots || [];
    if(n < 2 || !Array.isArray(g.rounds)) continue;
    const who = i=> !bots[i] ? "people" : bots[i].level==="hard" ? "Hard" : null, tot = Array(n).fill(0), h0 = H;
    for(const r of g.rounds){
      const cards = r.cards, dealer = r.dealerIndex;
      if(!Array.isArray(r.bids) || r.bids.length!==n || r.bids.some(b=> b==null) || !Array.isArray(r.plays) || r.plays.length!==cards || r.plays.some(p=> !Array.isArray(p.cards) || p.cards.length!==n)) break;
      const hands = Array.from({length:n}, ()=> []);
      for(const p of r.plays) for(const e of p.cards) hands[e.s].push(E.bcInt(e.c));
      const dealt = hands.map(h=> h.slice()), t = r.trumps==null || r.trumps==="N" ? -1 : E.BS.indexOf(r.trumps);
      const k = { n, dealer, cards, settings:st, tot:tot.slice(), left:cards - 1, lastHand:cards===1 }, seen = Array(n).fill(null);
      H++;
      for(let i=1;i<=n;i++){
        const s = (dealer + i) % n, w = who(s);
        if(w && !(r.bidAuto && r.bidAuto[s])){
          const d2 = r.bids[s] - E.bEst2(dealt[s], n), d3 = r.bids[s] - E.bEst3(dealt[s], s, seen, k);
          for(const key of ["all", band(cards)]){ put(B(w, n, key).e2, d2); put(B(w, n, key).e3, d3); }
          if(w==="people") put(per[g.players[s]] ||= stat(), d2);
        }
        seen[s] = r.bids[s];
      }
      const won = Array(n).fill(0);
      for(const p of r.plays){
        const tk = [];
        for(const e of p.cards){
          const s = e.s, c = E.bcInt(e.c), h = hands[s], w = who(s), led = tk.length ? E.bSuit(tk[0].c) : -1;
          const fol = led >= 0 ? h.filter(x=> E.bSuit(x)===led) : [], legal = fol.length ? fol : h;
          if(w && !e.auto && legal.length > 1 && legal.includes(c)){
            const need = r.bids[s] - won[s], dead = need < 0 || need > h.length;
            const P = play[w] ||= { n:0, fn:0, hit:STYLES.map(()=> 0), same:STYLES.map(()=> 0), lead:[0, 0], duck:[0, 0], high:[0, 0] };
            let top = -1;
            for(const x of tk) if(top < 0 || E.bBeats(x.c, top, t)) top = x.c;
            const wins = x=> top < 0 || E.bBeats(x, top, t);
            P.n++;
            if(tk.length) P.fn++;
            STYLES.forEach(([, f], j)=>{
              const x = E.bPolicy(h, tk, t, dead ? 1 : need, n, dead ? null : f);
              if(x===c) P.hit[j]++;
              if(tk.length && wins(x)===wins(c)) P.same[j]++;
            });
            if(!dead && need > 0 && need < h.length){
              if(!tk.length){ P.lead[0]++; if(E.bRank(c)===Math.max(...h.map(x=> E.bRank(x)))) P.lead[1]++; }
              else if(fol.length && tk.length < n - 1){
                const win = fol.filter(wins);
                if(win.length && win.length < fol.length){ P.duck[0]++; if(!wins(c)) P.duck[1]++; }
                if(win.length > 1 && wins(c)){ P.high[0]++; if(c===Math.max(...win)) P.high[1]++; }
              }
            }
          }
          tk.push({ s, c });
          h.splice(h.indexOf(c), 1);
        }
        won[p.win]++;
      }
      for(let s=0;s<n;s++) tot[s] += E.roundScore(r.bids[s], r.tricks ? r.tricks[s] : null, st);
    }
    if(H > h0) G++;
  }
  const L = [`People fit · ${G} games, ${H} hands played to the last card · bids and cards the clock played are left out`];
  L.push("", "Bids less the fitted model's guess, ±95% (bids counted). Hard is the control: the models are fitted on Hard's bids.");
  const sizes = [...new Set(Object.values(bid).flatMap(x=> Object.keys(x)))].map(Number).sort((a, b)=> a - b);
  for(const n of sizes){
    const pe = (bid.people || {})[n] || {}, hd = (bid.Hard || {})[n] || {};
    for(const key of ["all", ...BANDS.map(b=> b[0])]){
      const a = pe[key], b = hd[key];
      if(!a && !b) continue;
      L.push(`  ${n} players, ${key==="all" ? "every hand" : key}: people est2 ${show(a && a.e2)} · est3 ${show(a && a.e3)} | Hard est2 ${show(b && b.e2)} · est3 ${show(b && b.e3)}`);
    }
    const a = pe.all, b = hd.all;
    if(a && b && a.e2.n >= o.min && b.e2.n >= o.min) L.push(`  hoff at ${n} players (people less Hard, est2): ${sg(mean(a.e2) - mean(b.e2))} ±${Math.hypot(half(a.e2), half(b.e2)).toFixed(2)}`);
  }
  L.push("", "Cards: how often each play-out rule picks the card played, of choices between two or more legal cards (the exact card ±95 / the same side of the trick when following).");
  for(const w of ["people", "Hard"]){
    const P = play[w];
    if(P) L.push(`  ${w}, ${P.n} choices: ` + STYLES.map(([name], j)=> `${name} ${pm(P.hit[j], P.n)} / ${pc(P.same[j], P.fn)}`).join(" · "));
  }
  L.push("", "Wanting tricks with cards to spare:");
  for(const w of ["people", "Hard"]){
    const P = play[w];
    if(P) L.push(`  ${w}: led its highest card ${pm(P.lead[1], P.lead[0])} of ${P.lead[0]} leads · ducked ${pm(P.duck[1], P.duck[0])} of ${P.duck[0]} follows holding a winner and a loser in suit, not last · played the highest of two or more winners ${pm(P.high[1], P.high[0])} of ${P.high[0]}`);
  }
  if(o.who){
    L.push("", `Each person with ${o.min} or more bids, bid less est2's guess:`);
    for(const [name, a] of Object.entries(per).filter(x=> x[1].n >= o.min).sort((x, y)=> y[1].n - x[1].n)) L.push(`  ${name}: ${show(a)}`);
  }
  console.log(L.join("\n"));
}

main().catch(e=>{ console.error(e.message || e); process.exit(1); });
