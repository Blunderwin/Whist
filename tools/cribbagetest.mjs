// Cribbage check (§26): index.html's own cbShow and cbPegPts against hand-checked hands and pegging. Node 18+ on the Mac.
// node tools/cribbagetest.mjs
import { readFileSync } from "node:fs";

const NAMES = ["CB_RK", "CB_SET", "cbRk", "cbVal", "cbShow", "cbPegPts"];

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
const C = new Function(NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)();

let n = 0, fails = 0;
const eq = (what, got, want)=>{
  n++;
  if(JSON.stringify(got)!==JSON.stringify(want)){ fails++; console.log(`✗ ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const cards = s=> s.split(" ");
const show = (hand, st, crib, o)=> C.cbShow(cards(hand), st, !!crib, o || {}).total;
const peg = (s, o)=>{ const cs = cards(s); return cs.map((_, i)=> C.cbPegPts(cs.slice(0, i + 1), o || {}).total); };

eq("29", show("5H 5C 5S JD", "5D"), 29);
eq("28", show("5H 5C 5S 5D", "KS"), 28);
eq("24 from 7 7 8 8 9", show("7H 7C 8S 8D", "9C"), 24);
eq("24 from four 3s and a 9", show("3H 3C 3S 3D", "9C"), 24);
eq("nineteen", show("2H 4C 6S 8D", "TC"), 0);
eq("double run in hand", show("3H 4C 4S 5D", "KC"), 10);
eq("hand flush of 4", show("2H 4H 6H 8H", "KC"), 4);
eq("hand flush of 5", show("2H 4H 6H 8H", "KH"), 5);
eq("long flush", show("2H 4H 6H 8H", "KH", true && false, { longFlush:true }), 8);
eq("crib with 4 of a suit", show("2H 4H 6H 8H", "KC", true), 0);
eq("crib flush of 5", show("2H 4H 6H 8H", "KH", true), 5);
eq("starter flush off", show("2H 4H 6H 8C", "KH"), 0);
eq("starter flush in hand", show("2H 4H 6H 8C", "KH", false, { starterFlush:true }), 4);
eq("starter flush in crib", show("2H 4H 6H 8C", "KH", true, { starterFlush:true }), 4);
eq("nobs", show("JH 2C 4S 6D", "8H"), 1);
eq("no nobs", show("JH 2C 4S 6D", "8C"), 0);

eq("pegging 3,4,4,5 no double run", peg("3H 4C 4S 5D"), [0, 0, 2, 0]);
eq("pegging 3,4,5,4 repeat breaks the run", peg("3H 4C 5S 4D"), [0, 0, 3, 0]);
eq("pegging 4,4,5,6", peg("4H 4C 5S 6D"), [0, 2, 0, 3]);
eq("pegging 3,4,5,4,3 run after a repeat", peg("3H 4C 5S 4D 3C"), [0, 0, 3, 0, 3]);
eq("pegging 3,5,4,3,5 runs keep rolling", peg("3H 5C 4S 3D 5D"), [0, 0, 3, 5, 3]);
eq("pegging fifteen", peg("7H 8C"), [0, 2]);
eq("pegging thirty-one", peg("TH KC AS TD"), [0, 0, 0, 2]);
eq("pegging pair royal", peg("6H 6C 6S"), [0, 2, 6]);
eq("pegging double pair royal", peg("2H 2C 2S 2D"), [0, 2, 6, 12]);
eq("pegging run of 4 in any order", peg("2H 4C 3S 5D"), [0, 0, 3, 4]);
eq("pegging run broken", peg("2H 3C 9S 4D"), [0, 0, 0, 0]);
eq("pegging fifteen and a run", peg("4H 5C 6S"), [0, 0, 5]);
eq("pegging flushes on", peg("2H 4H 6H 8H AH", { pegFlush:true }), [0, 0, 0, 4, 5]);
eq("pegging flushes off", peg("2H 4H 6H 8H AH"), [0, 0, 0, 0, 0]);

console.log(fails ? `${fails} of ${n} checks failed` : `All ${n} checks pass`);
process.exit(fails ? 1 : 0);
