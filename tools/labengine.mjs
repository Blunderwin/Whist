// Shared by the local lab tools (§17, Local lab): the bot engine read out of index.html by name, and a seeded random source.
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

// One top-level definition from index.html, by name: a function to its closing brace, a const to its semicolon.
export function grab(html, name){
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

export const readPage = ()=> readFileSync(new URL("../index.html", import.meta.url), "utf8");

// The engine as the page lab's workers get it (labWorkerURL's list), plus the deal (prNew) and the constants it reads. B_EST2 only where the
// page has it, so the engine check can still read an older page.
export function engineSource(html){
  const m = html.match(/function labWorkerURL\(\)[\s\S]*?const fns = \[([^\]]*)\]/);
  if(!m) throw new Error("labWorkerURL's list of functions isn't in index.html");
  const names = ["OL_RANKS", "olRank", "BS", "bcInt", "bcStr", "bSuit", "bRank", "BOT_VERSION", "BOT_CFG", "BOT_PERSONAS", "DEFAULTS", "MAX_START_CARDS", "startCap", "B_EXACT", "B_MADE", "B_STATS", "prNew",
    ...["B_EST2", "B_EST3", "B_CALL"].filter(x=> html.includes(`\nconst ${x} =`)),
    ...m[1].split(",").map(s=> s.trim()).filter(Boolean)];
  return names.map(x=> grab(html, x)).join("\n");
}

// Runs the engine with its own console and Math, so a lab can count engine errors and hand it a seeded random source (rand.fn).
export function loadEngine(src, con, rand){
  const M = Object.create(Math);
  M.random = ()=> rand.fn();
  return new Function("crypto", "console", "Math", `${src}\nreturn { BOT_CFG, BOT_PERSONAS, B_STATS, prNew, prDeck, prBotMove, prGame, totals };`)(webcrypto, con, M);
}

// sfc32: a small seeded generator, so two engines or two seatings can draw the same random numbers.
export function seeded(a, b, c, d){
  const f = ()=>{ a |= 0; b |= 0; c |= 0; d |= 0; const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0; return (t >>> 0) / 4294967296; };
  for(let i=0;i<12;i++) f();
  return f;
}
export const seed = ()=> Array.from(webcrypto.getRandomValues(new Uint32Array(4)));

// The other games' referees, views and bots (§30, §32), read by cwgames.mjs and gamelab.mjs.
export const GM_NAMES = ["gmT", "OL_RANKS", "olRank", "olTop", "bShuffle",
  "BM_TR", "BM_PASS", "BM_LV", "bmPts", "bmShooter", "bmTot", "bmMoonOpts", "bmMoonPts", "bmBest", "bmPick", "bmMoonVal", "bmCards", "bmDeck", "bmTo", "bmLegal", "bmNew", "bmDeal", "bmPass", "bmPlay", "bmEnd", "bmChoose", "bmAct", "bmView", "bmSee", "bmSample",
  "bmRoll", "bmBotPlay", "bmBotPass", "bmBotMove",
  "PD_RANKS", "PD_SUITS", "pdRank", "pdRw", "pdCards", "pdSort", "pdBest", "pdTitle", "pdDeck", "pdGroups", "pdCheck", "pdNew", "pdDeal", "pdGive", "pdPlay",
  "pdPass", "pdNext", "pdClear", "pdEnd", "pdAct", "pdView", "PD_LV", "pdBotGive", "pdRoll", "pdBotMC", "pdBotPlay", "pdDue", "pdBotMove",
  "SH_K", "shRank", "shVal", "shSort", "shTop", "shGoes", "shCheck", "shGroups", "shNew", "shSwap", "shReady", "shSrc", "shFrom", "shCan", "shNext", "shOut",
  "shLay", "shPlay", "shTake", "shPick", "shFlip", "shAct", "shView", "SH_LV", "shBotSwaps", "shBotPlay", "shDue", "shBotMove",
  "LO_COL", "LO_ALL", "loNum", "loTop", "loOnTable", "loVal", "loBest", "loPool", "loCanClaim", "loWon", "loEnd", "loClaims", "loCanPlay", "loMoves", "loNew",
  "loDeal", "loPlay", "loNext", "loNextRound", "loAtLeast", "loEst", "loOdds", "loWinsWith", "LO_LV", "loBotPick", "loBotMove", "loAct", "loView",
  "EU_RANKS", "EU_SAME", "EU_LV", "euSuit", "euPow", "euTop", "euLegal", "euDeck", "euPts", "euNew", "euDeal", "euNext", "euGo", "euBid", "euDiscard", "euPlay", "euEnd",
  "euAct", "euView", "euSee", "euSample", "euRoll", "euBury", "euPassFit", "euPool", "euBidSim", "euBotBid", "euBotDisc", "euBotPlay", "euAuto", "euBotMove"];
// Cribbage's referee and bots (§26), as cwbot.mjs reads them, plus cbBotMove; they need a global ol and state for cbOpts.
export const CB_NAMES = ["OL_RANKS", "CB_RK", "CB_SET", "cbRk", "cbVal", "cbShow", "cbPegPts", "CB_LV", "CB_ALL", "cbSide", "bShuffle", "cbBotThrow", "cbBotPeg",
  "cbBotClaim", "cbBotCounter", "CB_CLAIM_MS", "CB_HOUSE", "cbOpts", "cbElig", "cbFloor", "cbDeck", "cbNew", "cbDeal", "cbScore", "cbRecord", "cbDiscard", "cbPlay", "cbNext",
  "cbShowStart", "cbShowStep", "cbClaim", "cbCounter", "cbReveal", "cbShowNext", "cbAdvance", "cbBotNext", "cbBotMove"];
