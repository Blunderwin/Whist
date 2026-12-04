// Bridge scoring check (§18): index.html's own br* functions against hand-checked deals. Node 18+ on the Mac.
// node tools/bridgetest.mjs
import { readFileSync } from "node:fs";

const NAMES = ["brTrickPts", "brUnder", "brParts", "brDealScore", "brHonours", "brChicagoVul", "brVul", "brSheet"];

// One top-level definition from index.html, by name, as tools/botlab.mjs reads it.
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
const B = new Function(NAMES.map(x=> grab(html, x)).join("\n") + `\nreturn { ${NAMES.join(", ")} };`)();

let n = 0, fails = 0;
const eq = (what, got, want)=>{
  n++;
  if(JSON.stringify(got)!==JSON.stringify(want)){ fails++; console.log(`✗ ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
// "4SX" is four spades doubled, "3N" three no trumps; by is declarer's seat (0 N, 1 E, 2 S, 3 W).
const C = (s, by=0)=>{ const m = /^([1-7])([CDHSN])(X{0,2})$/.exec(s); return { level:+m[1], strain:m[2], dbl:m[3].length, by }; };

[
  ["1N", 7, false, 90], ["3N", 9, false, 400], ["3N", 10, true, 630], ["4S", 10, false, 420],
  ["4H", 11, true, 650], ["5D", 11, false, 400], ["2C", 10, false, 150], ["2SX", 8, false, 470],
  ["2SX", 8, true, 670], ["1CXX", 7, false, 230], ["1NXX", 7, false, 560], ["1NXX", 7, true, 760],
  ["4SX", 11, false, 690], ["4SXX", 11, true, 1480], ["6S", 12, false, 980], ["6N", 12, true, 1440],
  ["7N", 13, true, 2220], ["3N", 7, false, -100], ["4H", 8, true, -200], ["4HX", 7, true, -800],
  ["3NX", 5, false, -800], ["3NXX", 8, false, -200], ["7NX", 9, true, -1100]
].forEach(([c, tricks, vul, want])=> eq(`${c} ${vul ? "vul" : "not vul"}, ${tricks} tricks`, B.brDealScore(C(c), tricks, vul), want));
eq("passed out", B.brDealScore(null, 0, false), 0);

eq("four trump honours", B.brHonours([[], [], ["AH", "KH", "QH", "JH", "2C"], []], "H"), [100, 0]);
eq("five trump honours", B.brHonours([[], [], [], ["AS", "KS", "QS", "JS", "TS"]], "S"), [0, 150]);
eq("four aces at no trumps", B.brHonours([[], ["AS", "AH", "AD", "AC"], [], []], "N"), [0, 150]);
eq("honours split", B.brHonours([["AH", "KH", "QH"], ["JH", "TH"], [], []], "H"), [0, 0]);
eq("four aces in a suit contract", B.brHonours([["AS", "AH", "AD", "AC"], [], [], []], "C"), [0, 0]);

eq("Chicago deal 1", B.brChicagoVul(0, 2), [false, false]);
eq("Chicago deal 2, East deals", B.brChicagoVul(1, 1), [false, true]);
eq("Chicago deal 3, South deals", B.brChicagoVul(2, 2), [true, false]);
eq("Chicago deal 4", B.brChicagoVul(3, 0), [true, true]);

const rubber = [
  { dealer:0, c:C("2S", 0), tricks:8, hands:[["AS", "KS", "QS", "JS"], [], [], []] },
  { dealer:1, c:C("3N", 1), tricks:9 },
  { dealer:2, c:C("4H", 2), tricks:9 },
  { dealer:3, c:C("2D", 3), tricks:10 },
  { dealer:0, c:C("4SX", 0), tricks:10 },
  { dealer:1, c:C("4S", 1), tricks:10 },
  { dealer:2, c:C("1N", 2), tricks:7 }
];
const r2 = B.brSheet(rubber.slice(0, 2), "rubber");
eq("rubber after a game: vulnerability", B.brVul(r2, 2), [false, true]);
eq("rubber after a game: partscores wiped", r2.part, [0, 0]);
const r = B.brSheet(rubber, "rubber");
eq("rubber below the line", r.below, [300, 260]);
eq("rubber above the line", r.above, [150, 590]);
eq("rubber total", r.total, [450, 850]);
eq("rubber games", r.games, [1, 2]);
eq("rubber done", r.done, true);
eq("rubber winner", r.winner, 1);
eq("rubber ignores deals after the end", r.rows.length, 6);

const c = B.brSheet([
  { dealer:0, c:C("3N", 0), tricks:9 },
  { dealer:1, c:null, tricks:0 },
  { dealer:1, c:C("4H", 1), tricks:9 },
  { dealer:2, c:C("2C", 2), tricks:8 },
  { dealer:3, c:C("1N", 0), tricks:8 },
  { dealer:0, c:C("7N", 0), tricks:13 }
], "chicago");
eq("Chicago below the line", c.below, [180, 0]);
eq("Chicago above the line", c.above, [530, 0]);
eq("Chicago total", c.total, [710, 0]);
eq("Chicago deals played", c.played, 4);
eq("Chicago done", c.done, true);
eq("Chicago winner", c.winner, 0);
eq("Chicago rows, pass-out included", c.rows.length, 5);

console.log(fails ? `${fails} of ${n} checks failed` : `All ${n} checks pass`);
process.exit(fails ? 1 : 0);
