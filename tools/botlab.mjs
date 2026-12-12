// Local Bot lab (§17, Local lab): same-deals match-ups between engine variants, played with index.html's own engine. Node 18+.
// node tools/botlab.mjs --only V2,PAT,HOLD             each against the first; a match-up stops once it's clear or flat
// node tools/botlab.mjs --only V1,V2 --search 0.25     a quick filter at a quarter of the samples
// node tools/botlab.mjs --merge shards                 one report from a folder of --out files (GitHub Actions: .github/workflows/botlab.yml)
// node tools/botlab.mjs --only IMP4,IMPS1 --lone V2    the user's table: each variant fills every seat but one, against one lone V2
// Every report is saved to lab/reports (--save 0 to skip).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { readPage, engineSource, loadEngine, seeded, seed, grab } from "./labengine.mjs";

// Every variant is a bot at its level: v picks the engine's version gates, cfg overrides BOT_CFG[level] as index.html has it.
// A team level (Expert, Impossible) teams with every seat at that level, so at most one variant per team level plays in a run, unless a lone seat (--lone) keeps them at separate tables.
const VARIANTS = [
  { key:"V1", level:"hard", v:1, cfg:{}, what:"Bots V1" },
  { key:"V2", level:"hard", v:2, cfg:{}, what:"own trump call" },
  { key:"V4", level:"hard", v:4, cfg:{}, what:"bit-pattern play-outs" },
  { key:"V4P", level:"hard", v:4, cfg:{ plain:true }, what:"bit-pattern play-outs and plain: the V4 bump candidate" },
  { key:"V4.1", level:"hard", v:4, cfg:{ spread:true }, what:"later bidders spread" },
  { key:"V4.2", level:"hard", v:4, cfg:{ exact:{ cards:12, samples:24, nodes:300000, solo:true } }, what:"solo exact endings (max^n)" },
  { key:"V4.3", level:"hard", v:4, cfg:{ reply:true }, what:"later bidders' best reply" },
  { key:"V4.4", level:"hard", v:4, cfg:{ read:0.25 }, what:"reads the play" },
  { key:"PAT", level:"hard", v:4, cfg:{ patient:true }, what:"patient: top trumps wait, the rest duck" },
  { key:"HOLD", level:"hard", v:4, cfg:{ hold:true }, what:"hold: second hand low without the ace" },
  { key:"P+H", level:"hard", v:4, cfg:{ patient:true, hold:true }, what:"patient and hold" },
  { key:"CHEAP", level:"hard", v:4, cfg:{ cheap:true }, what:"cheap: lowest winner when not last" },
  { key:"PLAIN", level:"hard", v:4, cfg:{ plain:true }, what:"persona bias and grab off" },
  { key:"TIGHT", level:"hard", v:4, cfg:{ wd:2 }, what:"bid weighting ±1 trick" },
  { key:"LOOSE", level:"hard", v:4, cfg:{ wd:8 }, what:"bid weighting ±2 tricks" },
  { key:"AA", level:"hard", v:4, cfg:{}, what:"V2 at v 4, no flags: A/A check" },
  { key:"SH.5", level:"hard", v:4, cfg:{ shade:0.5 }, what:"bids above 2 cost 0.5 a trick" },
  { key:"SH1", level:"hard", v:4, cfg:{ shade:1 }, what:"bids above 2 cost 1 a trick" },
  { key:"SPR.7", level:"hard", v:4, cfg:{ spr:0.7 }, what:"win-chance spread ×0.7: rivals' points weigh more" },
  { key:"SPR1.4", level:"hard", v:4, cfg:{ spr:1.4 }, what:"win-chance spread ×1.4" },
  { key:"FOIL", level:"hard", v:4, cfg:{ foil:true }, what:"busted seats in play-outs play against the rest" },
  { key:"BID4", level:"hard", v:4, cfg:{ bidSamples:864 }, what:"four times the bid samples" },
  { key:"V4PS", level:"hard", v:4, cfg:{ plain:true, spr:1.4 }, what:"V4P, spread ×1.4" },
  { key:"V4PS2", level:"hard", v:4, cfg:{ plain:true, spr:2 }, what:"V4P, spread ×2" },
  { key:"V4PB", level:"hard", v:4, cfg:{ plain:true, bidSamples:864 }, what:"V4P, four times the bid samples" },
  { key:"V4PSB", level:"hard", v:4, cfg:{ plain:true, spr:1.4, bidSamples:864 }, what:"V4P, spread ×1.4, four times the bid samples" },
  { key:"V4PX2", level:"hard", v:4, cfg:{ plain:true, samples:480 }, what:"V4P, twice the play-outs" },
  { key:"V4PX4", level:"hard", v:4, cfg:{ plain:true, samples:960 }, what:"V4P, four times the play-outs" },
  { key:"V4PX8", level:"hard", v:4, cfg:{ plain:true, samples:1920 }, what:"V4P, eight times the play-outs" },
  { key:"V4PX8B", level:"hard", v:4, cfg:{ plain:true, samples:1920, bidSamples:864 }, what:"V4PX8, four times the bid samples" },
  { key:"V4PX8SB", level:"hard", v:4, cfg:{ plain:true, spr:1.4, samples:1920, bidSamples:864 }, what:"V4PX8, spread ×1.4, four times the bid samples" },
  { key:"V4PX8E", level:"hard", v:4, cfg:{ plain:true, samples:1920, est2:1 }, what:"V4PX8, fitted bid model" },
  { key:"V4PX8EJ", level:"hard", v:4, cfg:{ plain:true, samples:1920, est2:1, hjit:0.15 }, what:"V4PX8, fitted bid model, rivals 15% random in play-outs" },
  { key:"V4PB8", level:"hard", v:4, cfg:{ plain:true, bidSamples:1728 }, what:"V4P, eight times the bid samples" },
  { key:"V4PB20", level:"hard", v:4, cfg:{ plain:true, bidSamples:4320 }, what:"V4P, twenty times the bid samples" },
  { key:"V4PR", level:"hard", v:4, cfg:{ plain:true, reply:true }, what:"V4P, later bidders' best reply" },
  { key:"V4PRB", level:"hard", v:4, cfg:{ plain:true, reply:true, bidSamples:864 }, what:"V4P, later bidders' best reply, four times the bid samples" },
  { key:"V4PE8", level:"hard", v:4, cfg:{ plain:true, exact:{ cards:8, samples:240, nodes:300000, solo:true } }, what:"V4P, solo exact endings from 8 cards" },
  { key:"V4PQ1", level:"hard", v:4, cfg:{ plain:true, wq:0.1 }, what:"V4P, hand points 0.1 of the score" },
  { key:"V4PQ5", level:"hard", v:4, cfg:{ plain:true, wq:0.5 }, what:"V4P, hand points 0.5 of the score" },
  { key:"V4PJ5", level:"hard", v:4, cfg:{ plain:true, hjit:0.05 }, what:"V4P, rivals 5% random in play-outs" },
  { key:"V4PJ15", level:"hard", v:4, cfg:{ plain:true, hjit:0.15 }, what:"V4P, rivals 15% random in play-outs" },
  { key:"V4PO", level:"hard", v:4, cfg:{ plain:true, otr:true }, what:"V4P, a rival picker's best call of all five" },
  { key:"V4PE", level:"hard", v:4, cfg:{ plain:true, est2:1 }, what:"V4P, fitted bid model (B_EST2), wd 4" },
  { key:"V4PEW", level:"hard", v:4, cfg:{ plain:true, est2:2 }, what:"V4P, fitted bid model (B_EST2) and its wd" },
  { key:"V4PJ25", level:"hard", v:4, cfg:{ plain:true, hjit:0.25 }, what:"V4P, rivals 25% random in play-outs" },
  { key:"V4PEJ", level:"hard", v:4, cfg:{ plain:true, est2:1, hjit:0.15 }, what:"V4P, fitted bid model, rivals 15% random in play-outs" },
  { key:"V4PE3", level:"hard", v:4, cfg:{ plain:true, est3:1 }, what:"V4P, bid model with context (B_EST3)" },
  { key:"V4PEF", level:"hard", v:4, cfg:{ plain:true, est2:1, ftr:1 }, what:"V4PE, a rival picker draws its call from the fitted model" },
  { key:"V4PEF2", level:"hard", v:4, cfg:{ plain:true, est2:1, ftr:2 }, what:"V4PE, a rival picker's calls averaged by the fitted model" },
  { key:"V4PE3F2", level:"hard", v:4, cfg:{ plain:true, est3:1, ftr:2 }, what:"V4PE3, a rival picker's calls averaged by the fitted model" },
  { key:"V4PEN5", level:"hard", v:4, cfg:{ plain:true, est2:1, fsd:0.5 }, what:"V4PE, later bids guessed with noise of half the fit's sd" },
  { key:"V4PEN1", level:"hard", v:4, cfg:{ plain:true, est2:1, fsd:1 }, what:"V4PE, later bids guessed with noise of the fit's sd" },
  { key:"V4PE3N5", level:"hard", v:4, cfg:{ plain:true, est3:1, fsd:0.5 }, what:"V4PE3, later bids guessed with noise of half the fit's sd" },
  { key:"V4PEB", level:"hard", v:4, cfg:{ plain:true, est2:1, bidSamples:864 }, what:"V4PE, four times the bid samples" },
  { key:"V4PESB", level:"hard", v:4, cfg:{ plain:true, est2:1, spread:true, bidSamples:864 }, what:"V4PE, spread, four times the bid samples" },
  { key:"V4PER", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r" }, what:"V4PE refitted on est3 bidders (slot r)" },
  { key:"V4PE3R", level:"hard", v:4, cfg:{ plain:true, est3:1, eslot:"r" }, what:"V4PE3 refitted on est3 bidders (slot r)" },
  { key:"V4PALL", level:"hard", v:4, cfg:{ plain:true, est3:1, ftr:2, hjit:0.15, samples:960, bidSamples:864 }, what:"est3, fitted calls averaged, rivals 15% random, four times the play-outs and bid samples" },
  { key:"V4PET", level:"hard", v:4, cfg:{ plain:true, est2:1, ftw:1 }, what:"V4PE, play samples weighed by the picker's fitted call" },
  { key:"V4PET5", level:"hard", v:4, cfg:{ plain:true, est2:1, ftw:0.5 }, what:"V4PE, play samples weighed by the picker's fitted call at half strength" },
  { key:"V4PEH6", level:"hard", v:4, cfg:{ plain:true, est2:1, wds:6 }, what:"V4PE, bid weighting tighter on hands under 6 cards" },
  { key:"V4PX8EB", level:"hard", v:4, cfg:{ plain:true, est2:1, samples:1920, bidSamples:864 }, what:"V4PE, eight times the play-outs, four times the bid samples" },
  { key:"V4PX8EBW", level:"hard", v:4, cfg:{ plain:true, est2:1, samples:1920, bidSamples:864, wd:2 }, what:"V4PX8EB, bid weighting ±1 trick" },
  { key:"V4PEWP", level:"hard", v:4, cfg:{ plain:true, est2:1, wdp:2 }, what:"V4PE, bid weighting ±1 trick in play only" },
  { key:"V4PERS", level:"hard", v:4, cfg:{ plain:true, est2:1, rs:4 }, what:"V4PE, play samples resampled by weight from four times the deals" },
  { key:"V4PEWPRS", level:"hard", v:4, cfg:{ plain:true, est2:1, wdp:2, rs:4 }, what:"V4PERS, bid weighting ±1 trick in play only" },
  { key:"V4PETRS", level:"hard", v:4, cfg:{ plain:true, est2:1, ftw:1, rs:4 }, what:"V4PERS, play samples weighed by the picker's fitted call" },
  { key:"V4PERS2", level:"hard", v:4, cfg:{ plain:true, est2:1, rs:2 }, what:"V4PE, play samples resampled by weight from twice the deals" },
  { key:"V4PERS8", level:"hard", v:4, cfg:{ plain:true, est2:1, rs:8 }, what:"V4PE, play samples resampled by weight from eight times the deals" },
  { key:"V4PX8ERS", level:"hard", v:4, cfg:{ plain:true, est2:1, samples:1920, rs:4 }, what:"V4PX8E, play samples resampled by weight from four times the deals" },
  { key:"V4PX8ETRS", level:"hard", v:4, cfg:{ plain:true, est2:1, samples:1920, ftw:1, rs:4 }, what:"V4PX8ERS, play samples weighed by the picker's fitted call" },
  { key:"V4PX20E", level:"hard", v:4, cfg:{ plain:true, est2:1, samples:4800 }, what:"V4PX8E, twenty times the play-outs: V4PX8ERS's cost spent on play-outs alone" },
  { key:"V4PERN", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1 }, what:"V4PER, later bids guessed with noise of the fit's sd" },
  { key:"V4PM", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5 }, what:"the model stack: V4PERN, play samples weighed by the picker's fitted call at half strength" },
  { key:"V4PMN15", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1.5, ftw:0.5 }, what:"V4PM, later bids guessed with noise of 1.5 times the fit's sd" },
  { key:"V4PMN2", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5 }, what:"V4PM, later bids guessed with noise of twice the fit's sd" },
  { key:"V4PMS", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"s", fsd:1, ftw:0.5 }, what:"V4PM refitted on its own bidders (slot s)" },
  { key:"V4PMRS", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, rs:2 }, what:"V4PM, play samples resampled by weight from twice the deals" },
  { key:"V4PMJ", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, hjit:0.15 }, what:"V4PM, rivals 15% random in play-outs" },
  { key:"V4PMB", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, bidSamples:864 }, what:"V4PM, four times the bid samples" },
  { key:"V4PX8ER", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", samples:1920 }, what:"V4PX8E refitted on est3 bidders (slot r)" },
  { key:"V4PX8EN", level:"hard", v:4, cfg:{ plain:true, est2:1, fsd:1, samples:1920 }, what:"V4PX8E, later bids guessed with noise of the fit's sd" },
  { key:"V4PX8M", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, samples:1920 }, what:"Hard as bumped: V4PX8 with the model stack" },
  { key:"V4PX8MRS", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, samples:1920, rs:2 }, what:"V4PX8M, play samples resampled by weight from twice the deals" },
  { key:"V4PX8MJ", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, samples:1920, hjit:0.15 }, what:"V4PX8M, rivals 15% random in play-outs" },
  { key:"V4PX8MB", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, samples:1920, bidSamples:864 }, what:"V4PX8M, four times the bid samples" },
  { key:"V4PX8MX", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, samples:1920, rs:2, hjit:0.15, bidSamples:864 }, what:"V4PX8M with every paid lever: resampled from twice the deals, rivals 15% random, four times the bid samples" },
  { key:"V4PX8M2", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15 }, what:"Hard as bumped on 9 Dec: V4PX8M with fsd 2, four times the bid samples, rivals 15% random" },
  { key:"V4PX8MBJ", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15 }, what:"V4PX8M, four times the bid samples, rivals 15% random (V4PX8M2 at fsd 1)" },
  { key:"V4M2W1", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15, wide:1 }, what:"Shipped Hard (V4PX8M2), a miss costs 1 a trick it misses by" },
  { key:"V4M2W2", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15, wide:2 }, what:"Shipped Hard, a miss costs 2 a trick it misses by" },
  { key:"V4M2W4", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15, wide:4 }, what:"Shipped Hard, a miss costs 4 a trick it misses by" },
  { key:"V4M2F2", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15, wide:2, wfree:1 }, what:"Shipped Hard, a miss costs 2 a trick past the first" },
  { key:"V4M2F4", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15, wide:4, wfree:1 }, what:"Shipped Hard, a miss costs 4 a trick past the first" },
  { key:"V4M2S2", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:2, ftw:0.5, samples:1920, bidSamples:864, hjit:0.15, wide:2, wshort:true }, what:"Shipped Hard, falling short costs 2 a trick; taking too many is free" },
  { key:"V4PMX", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, rs:2, hjit:0.15, bidSamples:864 }, what:"V4PM with every paid lever: resampled from twice the deals, rivals 15% random, four times the bid samples" },
  { key:"V4PMW3", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, wd:3 }, what:"V4PM, bid weighting ±1.2 tricks" },
  { key:"V4PMW6", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:0.5, wd:6 }, what:"V4PM, bid weighting ±1.7 tricks" },
  { key:"V4PMT1", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:1, ftw:1 }, what:"V4PM, the picker's fitted call at full strength" },
  { key:"V4PMN3", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:3, ftw:0.5 }, what:"V4PM, later bids guessed with noise of three times the fit's sd" },
  { key:"V4PMN4", level:"hard", v:4, cfg:{ plain:true, est2:1, eslot:"r", fsd:4, ftw:0.5 }, what:"V4PM, later bids guessed with noise of four times the fit's sd" },
  { key:"V4PEHO", level:"hard", v:4, cfg:{ plain:true, est2:1, hoff:-0.2 }, what:"V4PE, a person's bids guessed a fifth of a trick lower" },
  { key:"V4PEHP", level:"hard", v:4, cfg:{ plain:true, est2:1, hpol:{ hold:true, cheap:true } }, what:"V4PE, a person plays second hand low and lowest winner in play-outs" },
  { key:"PUND", level:"hard", v:4, person:true, cfg:{ plain:true, est2:1, under:0.3 }, what:"a stand-in person (lone seat): V4PE that bids one under its pick 30% of the time" },
  { key:"PHOLD", level:"hard", v:4, person:true, cfg:{ plain:true, est2:1, direct:{ hold:true, cheap:true } }, what:"a stand-in person (lone seat): V4PE's bids, cards by rule, second hand low and lowest winner" },
  { key:"MED", level:"medium", v:3, cfg:{}, what:"Medium (V3): a lone seat standing in for a typical person" },
  { key:"MED4", level:"medium", v:4, cfg:{}, what:"Medium at v 4: the shipped Medium" },
  { key:"EASY4", level:"easy", v:4, cfg:{}, what:"Easy at v 4: the shipped Easy" },
  { key:"EXP", level:"expert", v:3, cfg:{}, what:"Expert: team play, exact endings" },
  { key:"EXP4", level:"expert", v:4, cfg:{}, what:"Expert at v 4, no flags" },
  { key:"EXPS1", level:"expert", v:4, cfg:{ sum:1 }, what:"Expert: team points less everyone else's" },
  { key:"EXPS2", level:"expert", v:4, cfg:{ sum:2 }, what:"Expert: team points less twice everyone else's" },
  { key:"EXPR", level:"expert", v:4, cfg:{ exact:null }, what:"Expert: rollouts only, no exact endings" },
  { key:"EXPN", level:"expert", v:4, cfg:{ exact:{ cards:16, samples:40, nodes:1000000 } }, what:"Expert: exact endings on 1M nodes" },
  { key:"EXPS3", level:"expert", v:4, cfg:{ sum:3 }, what:"Expert: team points less three times everyone else's" },
  { key:"EXS2R", level:"expert", v:4, cfg:{ sum:2, exact:null }, what:"Expert: sum 2, rollouts only" },
  { key:"EXS3R", level:"expert", v:4, cfg:{ sum:3, exact:null }, what:"Expert: sum 3, rollouts only" },
  { key:"EXR4", level:"expert", v:4, cfg:{ sum:2, exact:null, samples:960, bidSamples:864 }, what:"Expert: sum 2, rollouts only, four times the play-outs and bid samples" },
  { key:"EXR8", level:"expert", v:4, cfg:{ sum:2, exact:null, samples:1920, bidSamples:1728 }, what:"Expert: sum 2, rollouts only, eight times the play-outs and bid samples" },
  { key:"EXS3M", level:"expert", v:4, cfg:{ sum:3, exact:null, made:10 }, what:"Expert: sum 3, rollouts only, 10 for each team contract made" },
  { key:"EXPL", level:"expert", v:4, cfg:{ sum:2, last:1 }, what:"Expert: sum 2, each bot's chance of finishing above you" },
  { key:"EXPS5", level:"expert", v:4, cfg:{ sum:5 }, what:"Expert: team points less five times everyone else's" },
  { key:"EXPS8", level:"expert", v:4, cfg:{ sum:8 }, what:"Expert: team points less eight times everyone else's" },
  { key:"EXPT", level:"expert", v:4, cfg:{ sumt:1 }, what:"Expert: sum = the team's seats" },
  { key:"EXPTL", level:"expert", v:4, cfg:{ sumt:1, last:1 }, what:"Expert: sum = the team's seats, each bot's chance of finishing above you" },
  { key:"EXTLR", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null }, what:"Expert: EXPTL, rollouts only" },
  { key:"EXTLR4", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864 }, what:"Expert: EXPTL, rollouts only, four times the play-outs and bid samples" },
  { key:"EXTLR8", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:1920, bidSamples:1728 }, what:"Expert: EXPTL, rollouts only, eight times the play-outs and bid samples" },
  { key:"EXTM10", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, made:10 }, what:"Expert: shipped (EXTLR4), 10 for each team contract made" },
  { key:"EXTM20", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, made:20 }, what:"Expert: shipped (EXTLR4), 20 for each team contract made" },
  { key:"EX2M8", level:"expert", v:4, cfg:{ sum:2, last:1, exact:null, samples:1920, bidSamples:1728, made:10 }, what:"Expert: your points weighed twice not three times, 10 a make, eight times the play-outs" },
  { key:"EXTM15", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, made:15 }, what:"Expert: shipped (EXTLR4), 15 for each team contract made" },
  { key:"E20X8", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:1920, bidSamples:1728, made:20 }, what:"Expert: EXTM20, eight times the play-outs" },
  { key:"E20L2", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20 }, what:"Expert: EXTM20, twice the weight on finishing above you" },
  { key:"EXTW2", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, wild:2 }, what:"Expert: shipped (EXTLR4), a team miss costs 2 a trick it misses by" },
  { key:"EXTW4", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, wild:4 }, what:"Expert: shipped (EXTLR4), a team miss costs 4 a trick it misses by" },
  { key:"E10W4", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, made:10, wild:4 }, what:"Expert: EXTM10, a team miss costs 4 a trick it misses by" },
  { key:"E20W2", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, made:20, wild:2 }, what:"Expert: EXTM20, a team miss costs 2 a trick it misses by" },
  { key:"E20LW2", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:2 }, what:"Expert: E20L2, a team miss costs 2 a trick it misses by" },
  { key:"E20W4", level:"expert", v:4, cfg:{ sumt:1, last:1, exact:null, samples:960, bidSamples:864, made:20, wild:4 }, what:"Expert: EXTM20, a team miss costs 4 a trick it misses by" },
  { key:"E20LW4", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:4 }, what:"Expert: E20L2, a team miss costs 4 a trick it misses by" },
  { key:"E15LW2", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:15, wild:2 }, what:"Expert: 15 a make, twice the weight on finishing above you, a team miss costs 2 a trick" },
  { key:"E20L3W2", level:"expert", v:4, cfg:{ sumt:1, last:3, exact:null, samples:960, bidSamples:864, made:20, wild:2 }, what:"Expert: 20 a make, three times the weight on finishing above you, a team miss costs 2 a trick" },
  { key:"E20L3W4", level:"expert", v:4, cfg:{ sumt:1, last:3, exact:null, samples:960, bidSamples:864, made:20, wild:4 }, what:"Expert: 20 a make, three times the weight on finishing above you, a team miss costs 4 a trick" },
  { key:"E20LW2E", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:2, est2:1 }, what:"Expert: shipped (E20LW2), fitted bid model" },
  { key:"E20LW2ER", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:2, est2:1, eslot:"r" }, what:"Expert: E20LW2E refitted on est3 bidders (slot r)" },
  { key:"E20LW2EN", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:2, est2:1, fsd:1 }, what:"Expert: E20LW2E, your bid guessed with noise of the fit's sd" },
  { key:"E20LW2M", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:2, est2:1, eslot:"r", fsd:1, ftw:0.5 }, what:"Expert: shipped (E20LW2) with Hard's model stack" },
  { key:"E20LW3M", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:3, est2:1, eslot:"r", fsd:1, ftw:0.5 }, what:"Expert: shipped (E20LW2M), a team miss costs 3 a trick it misses by" },
  { key:"E20LW4M", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:4, est2:1, eslot:"r", fsd:1, ftw:0.5 }, what:"Expert: shipped (E20LW2M), a team miss costs 4 a trick it misses by" },
  { key:"E20LW6M", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:6, est2:1, eslot:"r", fsd:1, ftw:0.5 }, what:"Expert: shipped (E20LW2M), a team miss costs 6 a trick it misses by" },
  { key:"E20LW8M", level:"expert", v:4, cfg:{ sumt:1, last:2, exact:null, samples:960, bidSamples:864, made:20, wild:8, est2:1, eslot:"r", fsd:1, ftw:0.5 }, what:"Expert: shipped (E20LW2M), a team miss costs 8 a trick it misses by" },
  { key:"IMP", level:"impossible", v:3, cfg:{}, what:"Impossible: sees every hand" },
  { key:"IMP4", level:"impossible", v:4, cfg:{}, what:"Impossible at v 4, no flags" },
  { key:"IMPS1", level:"impossible", v:4, cfg:{ sum:1 }, what:"Impossible: team points less everyone else's" },
  { key:"IMPS2", level:"impossible", v:4, cfg:{ sum:2 }, what:"Impossible: team points less twice everyone else's" },
  { key:"IMPS3", level:"impossible", v:4, cfg:{ sum:3 }, what:"Impossible: team points less three times everyone else's" },
  { key:"IMPJ", level:"impossible", v:4, cfg:{ samples:24, bidSamples:24, jit:0.15 }, what:"Impossible: 24 play-outs, seats off the team 15% random" },
  { key:"IMPX", level:"impossible", v:4, cfg:{ exact:{ cards:32, samples:1, nodes:600000 } }, what:"Impossible: exact from 32 cards, 600k nodes" },
  { key:"IMPN", level:"impossible", v:4, cfg:{ exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: exact from 28 cards, 2M nodes" },
  { key:"IMPS4", level:"impossible", v:4, cfg:{ sum:4 }, what:"Impossible: team points less four times everyone else's" },
  { key:"IMPS6", level:"impossible", v:4, cfg:{ sum:6 }, what:"Impossible: team points less six times everyone else's" },
  { key:"IMPNS3", level:"impossible", v:4, cfg:{ sum:3, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: exact from 28 cards, sum 3" },
  { key:"IMPNS5", level:"impossible", v:4, cfg:{ sum:5, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: exact from 28 cards, sum 5" },
  { key:"IMPNB", level:"impossible", v:4, cfg:{ sum:3, exact:{ cards:28, samples:1, nodes:2000000 }, samples:24, bidSamples:24, jit:0.15 }, what:"Impossible: IMPNS3, 24 play-outs a bid or early trick, seats off the team 15% random" },
  { key:"IMPNM", level:"impossible", v:4, cfg:{ sum:3, made:10, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: IMPNS3, 10 for each team contract made" },
  { key:"IMPW", level:"impossible", v:4, cfg:{ sum:3, exact:{ cards:40, samples:1, nodes:10000000 } }, what:"Impossible: sum 3, exact from 40 cards (bids too), 10M nodes" },
  { key:"IMPNL", level:"impossible", v:4, cfg:{ sum:3, last:1, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: IMPNS3, each bot's chance of finishing above you" },
  { key:"IMPNL3", level:"impossible", v:4, cfg:{ sum:3, last:3, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: IMPNS3, each bot's chance of finishing above you ×3" },
  { key:"IMPNT", level:"impossible", v:4, cfg:{ sumt:1, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: exact from 28 cards, sum = the team's seats" },
  { key:"IMPNTL", level:"impossible", v:4, cfg:{ sumt:1, last:1, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: IMPNT, each bot's chance of finishing above you" },
  { key:"IMPT32", level:"impossible", v:4, cfg:{ sumt:1, exact:{ cards:32, samples:1, nodes:5000000 } }, what:"Impossible: IMPNT, exact from 32 cards, 5M nodes" },
  { key:"IMPT32X", level:"impossible", v:4, cfg:{ sumt:1, exact:{ cards:32, samples:1, nodes:10000000 } }, what:"Impossible: IMPNT, exact from 32 cards, 10M nodes" },
  { key:"IMPT32S", level:"impossible", v:4, cfg:{ sumt:1, exact:{ cards:32, samples:1, nodes:5000000, share:true } }, what:"Impossible: IMPT32, one memo per decision" },
  { key:"IMPT32B", level:"impossible", v:4, cfg:{ sumt:1, exact:{ cards:32, samples:1, nodes:5000000, share:true, bid:28 } }, what:"Impossible: IMPT32S, bids exact from 28 cards" },
  { key:"IMPNTD", level:"impossible", v:4, cfg:{ sumt:1, ms:1500, exact:{ cards:28, samples:1, nodes:2000000 } }, what:"Impossible: IMPNT under a 1.5s deadline, as cw-bot plays it" },
  { key:"IMPT32D", level:"impossible", v:4, cfg:{ sumt:1, ms:1500, exact:{ cards:32, samples:1, nodes:5000000 } }, what:"Impossible: IMPT32 under a 1.5s deadline" },
  { key:"IMPT32SD", level:"impossible", v:4, cfg:{ sumt:1, ms:1500, exact:{ cards:32, samples:1, nodes:5000000, share:true } }, what:"Impossible: IMPT32S under a 1.5s deadline" },
  { key:"IMPT32BD", level:"impossible", v:4, cfg:{ sumt:1, ms:1500, exact:{ cards:32, samples:1, nodes:5000000, share:true, bid:28 } }, what:"Impossible: IMPT32B under a 1.5s deadline" },
  { key:"IMPT32BH", level:"impossible", v:4, cfg:{ sumt:1, ms:750, exact:{ cards:32, samples:1, nodes:5000000, share:true, bid:28 } }, what:"Impossible: IMPT32B under a 0.75s deadline (a server twice the Mac's time)" },
  { key:"IMPT32BQ", level:"impossible", v:4, cfg:{ sumt:1, ms:375, exact:{ cards:32, samples:1, nodes:5000000, share:true, bid:28 } }, what:"Impossible: IMPT32B under a 0.375s deadline (a phone at a quarter of a runner)" }
];

const shuffle = a=>{ for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; };
const mean = a=> a.reduce((x,y)=> x+y, 0) / a.length;
const sdev = a=>{ const m = mean(a); return Math.sqrt(a.reduce((x,y)=> x + (y-m)**2, 0) / (a.length-1)); };
// Per-variant counts a worker returns: cost, and in a lone run each team variant's games (g), bots' and lone points (bp, lp), contracts made and held by bots (bm, bh) and the lone seat (lm, lh), lone wins (lw), lone below every bot (ll),
// and the bots by place from the lone seat, left (l), across (c, every seat between) and right (r): seat-games (sl, sc, sr), points (pl, pc, pr), contracts made and held (ml, mc, mr, al, ac, ar),
// and bot contracts missed by 3 or more tricks (wb), those of them that fell short (ws);
// else each variant's seats (hg), their points (ht), places (hp, 1 is first, ties shared), wins (hw), contracts made and held (hm, hh), and contracts missed by 3 or more (hb), those falling short (hs).
const COST = ["ms", "moves", "errs", "exact", "dead", "g", "bp", "lp", "bm", "bh", "lm", "lh", "lw", "ll", "sl", "sc", "sr", "pl", "pc", "pr", "ml", "mc", "mr", "al", "ac", "ar", "wb", "ws", "hg", "ht", "hp", "hw", "hm", "hh", "hb", "hs"];

function opts(){
  const o = { games:15000, players:4, first:10, threads:Math.max(1, cpus().length - 1), only:VARIANTS.map(x=> x.key).join(","), vs:"first", look:1000, min:0.5, search:1, crn:1, save:1, out:"", merge:"", lone:"", minutes:0, elo:"" };
  const a = process.argv.slice(2), text = ["only", "vs", "out", "merge", "lone", "elo"];
  for(let i=0;i<a.length;i+=2){
    const k = a[i].replace(/^--/, "");
    if(!(k in o) || a[i+1]==null) throw new Error(`Options: --games N --players 2-7 --first N --threads N --only KEYS --vs first|all|KEY --lone KEY --elo random|KEY:N,KEY:N;... --minutes M --look N --min X --search F --crn 1|0 --save 1|0 --out FILE --merge DIR (keys: ${VARIANTS.map(x=> x.key).join(", ")})`);
    o[k] = text.includes(k) ? a[i+1] : Number(a[i+1]);
  }
  if(!(o.players >= 2 && o.players <= 7) || !(o.first >= 1) || !(o.games >= 2) || !(o.threads >= 1) || !(o.search > 0) || !(o.look >= 0) || !(o.min >= 0) || !(o.minutes >= 0) || ![0, 1].includes(o.crn) || ![0, 1].includes(o.save))
    throw new Error("--players takes 2 to 7; --first, --games, --threads and --search take positive numbers; --look, --min and --minutes zero or more; --crn and --save 1 or 0.");
  if(o.elo && o.players < 3) throw new Error("--elo needs 3 players or more: the app doesn't rate duels (§10).");
  return o;
}

function main(){
  const o = opts();
  if(o.merge) return merge(o);
  const vs = o.only.split(",").map(k=> VARIANTS.findIndex(x=> x.key===k.trim()));
  if(vs.length < 2 || vs.some(i=> i < 0) || new Set(vs).size!==vs.length) throw new Error(`--only takes two or more of ${VARIANTS.map(x=> x.key).join(", ")}`);
  const team = l=> l==="expert" || l==="impossible", lone = o.lone ? VARIANTS.findIndex(x=> x.key===o.lone) : -1;
  if(o.lone && lone < 0) throw new Error(`--lone takes one of ${VARIANTS.map(x=> x.key).join(", ")}`);
  if(o.elo && lone >= 0) throw new Error("--elo rates whole tables: it takes no lone seat.");
  if(vs.some(i=> VARIANTS[i].person)) throw new Error("A stand-in person (PUND, PHOLD) plays only as the lone seat: --lone.");
  if(lone >= 0 && team(VARIANTS[lone].level) && vs.some(i=> VARIANTS[i].level===VARIANTS[lone].level)) throw new Error("The lone seat can't share a team level with a variant: it would play on their team.");
  const teams = vs.map(i=> VARIANTS[i].level).filter(team);
  if(lone < 0 && new Set(teams).size!==teams.length) throw new Error("Two variants at one team level would play as one team: pick one of them, or seat them against a lone seat (--lone).");
  const star = o.vs!=="all", ref = !star || o.vs==="first" ? vs[0] : VARIANTS.findIndex(x=> x.key===o.vs);
  if(!vs.includes(ref)) throw new Error("--vs takes first, all or one of the --only variants.");
  const ups = [];
  if(star){ for(const i of vs) if(i!==ref) ups.push({ a:i, b:ref, stop:null }); }
  else for(let i=0;i<vs.length;i++) for(let j=i+1;j<vs.length;j++) ups.push({ a:vs[i], b:vs[j], stop:null });
  const html = readPage(), fit = Object.fromEntries(["B_EST2", "B_EST3", "B_CALL"].map(x=> [x, html.includes(`\nconst ${x} =`) ? new Function(`${grab(html, x)}\nreturn ${x};`)() : {}]));
  for(const i of lone >= 0 ? [...vs, lone] : vs){
    const c = VARIANTS[i].cfg, at = o.players + (c.eslot || "");
    const miss = [c.est2 && !fit.B_EST2[at] && `B_EST2 "${at}"`, c.est3 && !fit.B_EST3[at] && `B_EST3 "${at}"`, (c.ftr || c.ftw) && !fit.B_CALL[o.players] && `B_CALL "${o.players}"`].filter(Boolean);
    if(miss.length) throw new Error(`${VARIANTS[i].key} needs ${miss.join(" and ")}, which index.html doesn't hold: it would fall back to an older model and read as a false result. Run tools/estfit.mjs first.`);
  }
  if(o.elo) return eloRun(o, vs, html);
  const per = Math.max(1, Math.round(o.games / 2 / ups.length)), look = Math.round(o.look / 2), src = engineSource(html);
  const sent = ups.map(()=> 0), got = ups.map(()=> []), res = [], t0 = Date.now();
  const cost = Object.fromEntries(COST.map(k=> [k, VARIANTS.map(()=> 0)]));
  let cards = o.first, done = false, paintAt = 0, busy = 0;
  const finish = ()=>{
    if(done) return;
    done = true;
    pool.forEach(w=> w.terminate());
    const run = { o, vs, ref, star, ups, res, cost, cards, ms:Date.now() - t0, planned:ups.length * per };
    if(o.out) writeFileSync(o.out, JSON.stringify(run));
    const text = report(run);
    console.log("\n" + text);
    if(o.save && res.length) console.log(`\nSaved to ${save(text, "mac")}`);
    process.exit(0);
  };
  const send = w=>{
    let u = -1;
    if(!(o.minutes && Date.now() - t0 > o.minutes * 60000)) ups.forEach((x,i)=>{ if(!x.stop && sent[i] < per && (u < 0 || sent[i] < sent[u])) u = i; });
    if(u >= 0){ sent[u]++; busy++; w.postMessage([ups[u].a, ups[u].b]); }
    else if(!busy) finish();
  };
  // Early stop (§17, Local lab): at each look, clear beyond 3.29 standard errors (Haybittle–Peto), flat when the ±95% range sits inside ±min.
  const check = i=>{
    const d = got[i], k = d.length;
    if(!look || ups[i].stop || k % look) return;
    const m = mean(d), se = sdev(d) / Math.sqrt(k);
    if(Math.abs(m) > 3.29 * se) ups[i].stop = `clear at ${k*2} games`;
    else if(Math.abs(m) + 1.96 * se < o.min) ups[i].stop = `flat at ${k*2} games`;
  };
  const pool = Array.from({length:Math.min(o.threads, ups.length * per)}, ()=>{
    const w = new Worker(fileURLToPath(import.meta.url), { workerData:{ src, n:o.players, cards:o.first, search:o.search, crn:!!o.crn, lone } });
    w.on("message", m=>{
      busy--;
      res.push({ a:m.a, b:m.b, d:m.d }); cards = m.cards;
      for(const k of COST) m[k].forEach((x,i)=>{ cost[k][i] += x; });
      const i = ups.findIndex(u=> u.a===m.a && u.b===m.b);
      got[i].push(m.d[0]); check(i);
      if(Date.now() - paintAt > 5000){
        paintAt = Date.now();
        const live = ups.filter((u,j)=> !u.stop && sent[j] < per).length;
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

// One report from a folder of shards (--out files of one setup), as GitHub Actions' last job runs it.
function merge(o){
  const runs = readdirSync(o.merge).filter(f=> f.endsWith(".json")).map(f=> JSON.parse(readFileSync(join(o.merge, f), "utf8")));
  if(!runs.length) throw new Error(`No shard files (.json) in ${o.merge}`);
  if(runs[0].elo) return eloMerge(o, runs);
  const A = runs[0], same = r=> JSON.stringify([r.vs, r.ref, r.star, r.o.players, r.o.first, r.o.search, r.o.crn, r.o.lone || ""]);
  if(runs.some(r=> same(r)!==same(A))) throw new Error("The shards don't share one setup (variants, reference, players, first hand, search, shared randoms, lone seat).");
  const cost = Object.fromEntries(Object.keys(A.cost).map(k=> [k, VARIANTS.map((_,i)=> runs.reduce((a,r)=> a + (r.cost[k][i] || 0), 0))]));
  const ups = A.ups.map(u=>{
    const n = runs.filter(r=> r.ups.find(x=> x.a===u.a && x.b===u.b).stop).length;
    return { a:u.a, b:u.b, stop:n ? `stopped early in ${n} of ${runs.length} shards` : null };
  });
  const text = report({ ...A, ups, cost, res:runs.flatMap(r=> r.res), ms:Math.max(...runs.map(r=> r.ms)), planned:runs.reduce((a,r)=> a + r.planned, 0), shards:runs.length });
  console.log(text);
  if(o.save) console.log(`\nSaved to ${save(text, process.env.LAB_PART ? "actions-" + process.env.LAB_PART : "actions")}`);
}

// Saves a report to lab/reports (§17, Local lab), headed by the command or the Actions run, so past runs stay in the repo.
function save(text, where){
  const d = new Date(), p = x=> String(x).padStart(2, "0"), dir = new URL("../lab/reports/", import.meta.url), e = process.env;
  const file = new URL(`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${where}.txt`, dir);
  const head = e.GITHUB_SHA ? `GitHub Actions run ${e.GITHUB_RUN_NUMBER} · branch ${e.GITHUB_REF_NAME} · commit ${e.GITHUB_SHA.slice(0, 7)}` : `node tools/botlab.mjs ${process.argv.slice(2).join(" ")}`;
  mkdirSync(dir, { recursive:true });
  writeFileSync(file, `${head}\n\n${text}\n`);
  return fileURLToPath(file);
}

function report({ o, vs, ref, star, ups, res, cost, cards, ms, planned, shards }){
  if(!res.length) return "No games finished.";
  const lone = o.lone ? VARIANTS.findIndex(x=> x.key===o.lone) : -1;
  const K = vs.length, key = (a,b)=> a+"|"+b, by = {};
  for(const r of res) (by[key(r.a, r.b)] ||= []).push(r.d);
  const marg = a=> a.length < 2 ? NaN : 1.96 * sdev(a) / Math.sqrt(a.length);
  const edge = (B, i, j, q)=>{ const a = B[key(i,j)], b = B[key(j,i)]; return a ? mean(a.map(d=> d[q])) : b ? -mean(b.map(d=> d[q])) : 0; };
  // Each against the reference directly (--vs), or least squares over a full round robin: each variant's average edge over the field, less the reference's.
  const rate = (B, q)=>{
    const s = {};
    if(star){ for(const i of vs) s[i] = i===ref ? 0 : edge(B, i, ref, q); return s; }
    for(const i of vs) s[i] = vs.reduce((a,j)=> a + (j===i ? 0 : edge(B, i, j, q)), 0) / K;
    const r = s[ref]; for(const i of vs) s[i] -= r;
    return s;
  };
  const R = [0, 1].map(q=> rate(by, q)), boot = [0, 1].map(()=> Object.fromEntries(vs.map(i=> [i, []])));
  for(let b=0;b<300;b++){
    const B = {};
    for(const k in by){ const a = by[k]; B[k] = a.map(()=> a[Math.floor(Math.random()*a.length)]); }
    [0, 1].forEach(q=>{ const s = rate(B, q); for(const i of vs) boot[q][i].push(s[i]); });
  }
  const band = (q, i)=>{ const a = boot[q][i].slice().sort((x,y)=> x-y); return (a[Math.floor(a.length*0.975)] - a[Math.floor(a.length*0.025)]) / 2; };
  const sg = x=> (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(1), pad = (s, w)=> String(s).padEnd(w);
  const refMs = cost.ms[ref] / Math.max(1, cost.moves[ref]), lines = [];
  lines.push(`Local lab · ${o.players} players, first hand ${cards} · ${[...new Set(vs.map(i=> VARIANTS[i].level))].join(", ")}${lone >= 0 ? ` · ${o.players - 1} against a lone ${VARIANTS[lone].key}` : ""}${o.search!==1 ? ` · search ×${o.search}` : ""}${o.crn ? "" : " · shared randoms off"}${shards ? ` · ${shards} shards` : ""} · ${res.length*2}${res.length < planned ? ` of up to ${planned*2}` : ""} games, ${res.length} same-deals pairs, about ${Math.round(res.length / ups.length)} per match-up · ${Math.round(ms/60000)} min`);
  lines.push(star ? `Each against ${VARIANTS[ref].key} directly (±95%). Clear only when a range misses 0.` : `Ratings against ${VARIANTS[ref].key}, every match-up pooled (±95%). Clear only when a range misses 0.`);
  if(lone >= 0) lines.push("Margin is the bots' average less the lone seat's points; fewer lone makes is how much less of its contracts the lone seat makes, in points of share. Same deals, same lone seat.");
  const lbl = lone >= 0 ? ["margin", "fewer lone makes"] : ["pts a game", "win share"], w = lone >= 0 ? [20, 30] : [22, 24];
  for(const i of vs.slice().sort((a,b)=> R[0][b] - R[0][a])){
    const per = cost.ms[i] / Math.max(1, cost.moves[i]), u = star && ups.find(x=> x.a===i);
    const score = star && i===ref ? pad("reference", w[0] + w[1] + 1) : `${pad(`${sg(R[0][i])} ±${band(0, i).toFixed(1)} ${lbl[0]}`, w[0])} ${pad(`${sg(R[1][i]*100)} ±${(band(1, i)*100).toFixed(1)} ${lbl[1]}`, w[1])}`;
    lines.push(`  ${pad(VARIANTS[i].key, 5)} ${score} ${pad(`${per.toFixed(1)} ms a move (×${(per/refMs).toFixed(1)})`, 26)} ${u && u.stop ? u.stop + " · " : ""}${cost.exact[i] ? `exact fell back ${Math.round(100*cost.dead[i]/cost.exact[i])}% of ${cost.exact[i]} · ` : ""}${cost.errs[i] ? cost.errs[i]+" engine errors · " : ""}${VARIANTS[i].what}`);
  }
  if(lone >= 0){
    lines.push("", `Each variant's own games against the lone ${VARIANTS[lone].key}, a game:`);
    const pc = (x, y)=> Math.round(100 * x / Math.max(1, y)) + "%";
    for(const i of vs) if(cost.g[i]) lines.push(`  ${pad(VARIANTS[i].key, 6)} bots ${pad((cost.bp[i]/cost.g[i]).toFixed(1), 6)} lone ${pad((cost.lp[i]/cost.g[i]).toFixed(1), 6)} bots made ${pad(pc(cost.bm[i], cost.bh[i]), 5)} lone made ${pad(pc(cost.lm[i], cost.lh[i]), 5)} lone won ${pad(pc(cost.lw[i], cost.g[i]), 5)} lone last ${pc(cost.ll[i], cost.g[i])}`);
    lines.push("", `Bots by place from the lone ${VARIANTS[lone].key}, points and contracts made a game:`);
    const at = (i, p)=> (cost["s"+p] || [])[i] ? `${pad((cost["p"+p][i]/cost["s"+p][i]).toFixed(1), 6)} ${pad(pc(cost["m"+p][i], cost["a"+p][i]), 5)}` : pad("–", 12);
    for(const i of vs) if(cost.g[i]) lines.push(`  ${pad(VARIANTS[i].key, 6)} left ${at(i, "l")} across ${at(i, "c")} right ${at(i, "r")}`);
    lines.push("", "Wild busts, bot contracts missed by 3 or more tricks, a game (short: 3 or more under the bid):");
    for(const i of vs) if(cost.g[i] && cost.wb) lines.push(`  ${pad(VARIANTS[i].key, 6)} ${(cost.wb[i]/cost.g[i]).toFixed(2)}${cost.ws ? ` · short ${(cost.ws[i]/cost.g[i]).toFixed(2)}` : ""}`);
  }
  if(lone < 0){
    lines.push("", "Each variant's own seats, a game (raw: read against the reference in the same run):");
    const pc = (x, y)=> Math.round(100 * x / Math.max(1, y)) + "%";
    for(const i of vs) if(cost.hg[i]) lines.push(`  ${pad(VARIANTS[i].key, 6)} pts ${pad((cost.ht[i]/cost.hg[i]).toFixed(1), 6)} made ${pad(pc(cost.hm[i], cost.hh[i]), 5)} place ${pad((cost.hp[i]/cost.hg[i]).toFixed(2), 5)} won ${pad(pc(cost.hw[i], cost.hg[i]), 5)}${cost.hb ? ` wild busts a seat ${(cost.hb[i]/cost.hg[i]).toFixed(2)}, short ${(cost.hs[i]/cost.hg[i]).toFixed(2)}` : ""}`);
  }
  if(!star){
    const st = ups.filter(u=> u.stop);
    if(st.length) lines.push("", "Stopped early: " + st.map(u=> `${VARIANTS[u.a].key}–${VARIANTS[u.b].key} ${u.stop}`).join(", ") + ".");
    for(const [q, title, f] of [[0, lone >= 0 ? "points of margin" : "points a game", 1], [1, lone >= 0 ? "points of fewer lone makes" : "points of win share", 100]]){
      lines.push("", `Head to head, row against column, ${title} (±95%):`);
      lines.push("       " + vs.map(j=> pad(VARIANTS[j].key, 14)).join(""));
      for(const i of vs) lines.push(pad(VARIANTS[i].key, 7) + vs.map(j=>{
        if(i===j) return pad("·", 14);
        const a = by[key(i,j)] || by[key(j,i)];
        if(!a) return pad("–", 14);
        const s = by[key(i,j)] ? 1 : -1, x = a.map(d=> d[q] * f * s);
        return pad(`${sg(mean(x))} ±${marg(x).toFixed(1)}`, 14);
      }).join(""));
    }
  }
  if(ups.some(u=> u.stop)) lines.push("", `Early stops: clear is beyond 3.29 standard errors at a look, flat is a whole range inside ±${o.min} points. A clear stop's edge reads a little high: re-run a close one with --look 0.`);
  lines.push("", "Engine errors are moves where the engine threw and prBotMove played safe: any at all is a bug.");
  return lines.join("\n");
}

// Elo mode (§17, Local lab, Elo mode): whole tables played once each, rated afterwards as the app rates people.
function eloRun(o, vs, html){
  const tables = eloTables(o, vs), src = engineSource(html), res = [], t0 = Date.now();
  const cost = Object.fromEntries(COST.map(k=> [k, VARIANTS.map(()=> 0)]));
  let cards = o.first, done = false, paintAt = 0, busy = 0, sent = 0;
  const finish = ()=>{
    if(done) return;
    done = true;
    pool.forEach(w=> w.terminate());
    const run = { o, vs, res, cost, cards, ms:Date.now() - t0, elo:true };
    if(o.out) writeFileSync(o.out, JSON.stringify(run));
    const text = eloReport(run, html);
    console.log("\n" + text);
    if(o.save && res.length) console.log(`\nSaved to ${save(text, "mac")}`);
    process.exit(0);
  };
  const send = w=>{
    if(sent < o.games && !(o.minutes && Date.now() - t0 > o.minutes * 60000)){ sent++; busy++; w.postMessage(["elo", eloSeat(tables, vs, o.players)]); }
    else if(!busy) finish();
  };
  const pool = Array.from({length:Math.min(o.threads, o.games)}, ()=>{
    const w = new Worker(fileURLToPath(import.meta.url), { workerData:{ src, n:o.players, cards:o.first, search:o.search, crn:false, lone:-1 } });
    w.on("message", m=>{
      busy--;
      res.push({ s:m.s, t:m.t, r:m.r }); cards = m.cards;
      for(const k of COST) m[k].forEach((x,i)=>{ cost[k][i] += x; });
      if(Date.now() - paintAt > 5000){ paintAt = Date.now(); process.stdout.write(`\r${res.length} games · ${Math.round(res.length / ((Date.now() - t0) / 60000))} a minute   `); }
      send(w);
    });
    w.on("error", e=>{ console.error("\nA worker failed; stopping with what's done:", e); finish(); });
    return w;
  });
  pool.forEach(send);
  process.on("SIGINT", finish);
}
// --elo random seats every seat from the --only pool at random; else tables KEY:N,KEY:N;KEY:N,... each drawn about equally often, seats shuffled.
function eloTables(o, vs){
  if(o.elo==="random") return null;
  return o.elo.split(";").map(t=>{
    const seat = t.split(",").flatMap(p=>{
      const [k, c] = p.split(":"), i = VARIANTS.findIndex(x=> x.key===k);
      if(!vs.includes(i) || !(Number(c) >= 1)) throw new Error(`--elo: ${p} isn't KEY:N with KEY in --only`);
      return Array(Number(c)).fill(i);
    });
    if(seat.length!==o.players) throw new Error(`--elo: ${t} seats ${seat.length}, not ${o.players}`);
    return seat;
  });
}
function eloSeat(T, vs, n){ return shuffle(T ? T[Math.floor(Math.random()*T.length)].slice() : Array.from({length:n}, ()=> vs[Math.floor(Math.random()*vs.length)])); }
// Shards' games are interleaved one by one, as if played at once.
function eloMerge(o, runs){
  const A = runs[0], same = r=> JSON.stringify([r.vs, r.o.players, r.o.first, r.o.search, r.o.elo]);
  if(runs.some(r=> same(r)!==same(A))) throw new Error("The shards don't share one setup (variants, players, first hand, search, tables).");
  const cost = Object.fromEntries(Object.keys(A.cost).map(k=> [k, VARIANTS.map((_,i)=> runs.reduce((a,r)=> a + (r.cost[k][i] || 0), 0))])), res = [];
  for(let i=0; runs.some(r=> i < r.res.length); i++) for(const r of runs) if(i < r.res.length) res.push(r.res[i]);
  const text = eloReport({ ...A, cost, res, ms:Math.max(...runs.map(r=> r.ms)), shards:runs.length }, readPage());
  console.log(text);
  if(o.save) console.log(`\nSaved to ${save(text, process.env.LAB_PART ? "actions-" + process.env.LAB_PART : "actions")}`);
}
// The page's own eloRatings (§10), read by name, over every game in play order from the start. Each variant is ELO_STABLE players and a
// seat takes one not already at its table; a player's rating is its average over the second half of its games, a variant's the
// games-weighted average of its players (±95% across them).
const ELO_STABLE = 8;
function eloReport({ o, vs, res, cost, cards, ms, shards }, html){
  if(!res.length) return "No games finished.";
  const eloRatings = new Function("state", "totals", "isDuel", `${["NORM_STANDARD_CARDS", "ELO_START", "eloK", "eloRatings"].map(x=> grab(html, x)).join("\n")}\nreturn eloRatings;`)({ games:{} }, g=> g.t, g=> g.players.length===2);
  const games = res.map((g, k)=>{ const free = {}; return { finishedAt:k + 1, players:g.s.map(x=> x + "#" + (free[x] ||= shuffle([...Array(ELO_STABLE).keys()])).pop()), t:g.t, rounds:Array(g.r).fill(null), settings:{ startCards:cards } }; });
  const E = eloRatings(games), by = {};
  for(const e of [...E.ranked, ...E.ranking]){ const h = e.hist.slice(Math.floor(e.hist.length / 2)); if(h.length) (by[e.name.split("#")[0]] ||= []).push({ r:mean(h), n:h.length }); }
  const seen = vs.filter(i=> by[i]), rate = i=> by[i].reduce((a,x)=> a + x.r*x.n, 0) / by[i].reduce((a,x)=> a + x.n, 0);
  const band = i=> by[i].length > 1 ? 1.96 * sdev(by[i].map(x=> x.r)) / Math.sqrt(by[i].length) : NaN;
  const pad = (s, w)=> String(s).padEnd(w), pc = (x, y)=> Math.round(100 * x / Math.max(1, y)) + "%", team = i=> ["expert", "impossible"].includes(VARIANTS[i].level), lines = [];
  lines.push(`Local lab · Elo · ${o.players} players, first hand ${cards} · ${o.elo==="random" ? "every seat drawn at random from the pool" : "tables " + o.elo}${o.search!==1 ? ` · search ×${o.search}` : ""}${shards ? ` · ${shards} shards` : ""} · ${res.length} games · ${Math.round(ms/60000)} min`);
  lines.push(`The page's own Elo (eloRatings, §10), every player from the start, games in play order. Each variant is ${ELO_STABLE} players; its rating is their average over the second half of their games (±95% across them). The players average 1500, so the scale is this pool's: read gaps.`);
  const lad = seen.slice().sort((a,b)=> rate(b) - rate(a));
  for(const i of lad){
    const per = cost.ms[i] / Math.max(1, cost.moves[i]);
    lines.push(`  ${pad(VARIANTS[i].key, 9)} ${pad(`${Math.round(rate(i))} ±${Math.round(band(i))}`, 11)} ${pad(`seats ${cost.hg[i]}`, 13)} pts ${pad((cost.ht[i]/cost.hg[i]).toFixed(1), 6)} made ${pad(pc(cost.hm[i], cost.hh[i]), 5)} place ${pad((cost.hp[i]/cost.hg[i]).toFixed(2), 5)} won ${pad(pc(cost.hw[i], cost.hg[i]), 5)} ${pad(`${per.toFixed(1)} ms a move`, 16)} ${cost.exact[i] ? `exact fell back ${pc(cost.dead[i], cost.exact[i])} · ` : ""}${cost.errs[i] ? cost.errs[i] + " engine errors · " : ""}${VARIANTS[i].what}`);
  }
  if(lad.length > 1) lines.push("", "Gaps down the ladder: " + lad.slice(1).map((i,k)=> `${VARIANTS[lad[k]].key} − ${VARIANTS[i].key} ${Math.round(rate(lad[k]) - rate(i))}`).join(" · ") + ".");
  const tb = {};
  for(const g of res){
    const c = {}, top = Math.max(...g.t), nw = g.t.filter(x=> x===top).length;
    g.s.forEach(x=>{ c[x] = (c[x] || 0) + 1; });
    for(const v in c){
      if(!team(+v) || c[v]===g.s.length) continue;
      const T = (tb[v] ||= {})[c[v]] ||= { g:0, b:0, bn:0, w:0 };
      T.g++;
      g.s.forEach((x,i)=>{
        if(x!==+v) return;
        if(g.t[i]===top) T.w += 1/nw;
        g.s.forEach((y,j)=>{ if(y!==+v){ T.bn++; T.b += g.t[i] > g.t[j] ? 1 : g.t[i]===g.t[j] ? 0.5 : 0; } });
      });
    }
  }
  if(Object.keys(tb).length){
    lines.push("", "Team levels by their seats at the table: tables, the share of the other seats each of its bots beat, and how often one of its bots won.");
    for(const v in tb) lines.push(`  ${pad(VARIANTS[v].key, 9)} ` + Object.entries(tb[v]).map(([k, T])=> `${k} of ${o.players}: ${T.g} tables, beat ${pc(T.b, T.bn)}, won ${pc(T.w, T.g)}`).join(" · "));
  }
  lines.push("", "Engine errors are moves where the engine threw and prBotMove played safe: any at all is a bug.");
  return lines.join("\n");
}

// A job: one seating and one deck per hand, played twice with the two variants on alternate seats, then swapped. With crn each seat draws
// from its own seeded stream, replayed for the swap, so the two variants in a seat see the same random numbers.
function worker(){
  const { src, n, cards, search, crn, lone } = workerData, errs = VARIANTS.map(()=> 0), rand = { fn:Math.random };
  let cur = 0;
  const quiet = { warn:()=>{ errs[cur]++; }, error:()=>{ errs[cur]++; }, log:()=>{} };
  const E = loadEngine(src, quiet, rand);
  const cfgs = VARIANTS.map(x=>{
    // v4 (the shipped V4 settings) is left out, so every variant stays its cfg over the flagless level (§17, V4 bump).
    const { v4, ...base } = E.BOT_CFG[x.level], c = { ...base, ...x.cfg };
    if(search!==1 && c.samples > 1){ c.samples = Math.max(1, Math.round(c.samples*search)); c.bidSamples = Math.max(1, Math.round(c.bidSamples*search)); }
    return c;
  });
  // Elo mode: one game at the seating main drew, each seat on Math.random.
  const eloGame = seat=>{
    const S = Object.fromEntries(COST.map(k=> [k, VARIANTS.map(()=> 0)])), per = shuffle(E.BOT_PERSONAS.slice());
    errs.fill(0); rand.fn = Math.random;
    const P = E.prNew(seat.map((x,i)=> ({ name:"Seat "+i, bot:{ persona:per[i % per.length], level:VARIANTS[x].level, v:VARIANTS[x].v } })), cards, null);
    while(P.status==="play"){
      cur = seat[P.turn]; E.BOT_CFG[VARIANTS[cur].level] = cfgs[cur];
      const t = performance.now(), x0 = E.B_STATS.exact, d0 = E.B_STATS.dead;
      E.prBotMove(P); S.ms[cur] += performance.now() - t; S.moves[cur]++;
      S.exact[cur] += E.B_STATS.exact - x0; S.dead[cur] += E.B_STATS.dead - d0;
    }
    const tot = E.totals(E.prGame(P)), top = Math.max(...tot), nw = tot.filter(x=> x===top).length;
    seat.forEach((x,i)=>{ const tie = tot.filter(y=> y===tot[i]).length; S.hg[x]++; S.ht[x] += tot[i]; S.hp[x] += 1 + tot.filter(y=> y > tot[i]).length + (tie-1)/2; S.hw[x] += tot[i]===top ? 1/nw : 0; });
    for(const r of P.rounds) r.bids.forEach((x,i)=>{ S.hh[seat[i]]++; if(x===r.tricks[i]) S.hm[seat[i]]++; });
    return { s:seat, t:tot, r:P.rounds.length, ...S, errs:errs.slice(), cards:P.settings.startCards };
  };
  parentPort.on("message", ([a, b])=>{
    if(a==="elo") return parentPort.postMessage(eloGame(b));
    const S = Object.fromEntries(COST.map(k=> [k, VARIANTS.map(()=> 0)])), { ms, moves, exact, dead } = S, d = [0, 0];
    errs.fill(0);
    const per = shuffle(E.BOT_PERSONAS.slice()), dealer = Math.floor(Math.random()*n), decks = Array.from({length:cards}, ()=> E.prDeck()), sd = Array.from({length:n}, seed), L = lone >= 0 ? Math.floor(Math.random()*n) : -1;
    let dealt = cards;
    for(const flip of [false, true]){
      const seat = Array.from({length:n}, (_,i)=> L >= 0 ? (i===L ? lone : flip ? b : a) : (i % 2===0)!==flip ? a : b), gens = sd.map(x=> seeded(...x));
      const P = E.prNew(seat.map((x,i)=> ({ name:"Seat "+i, bot:{ persona:per[i % per.length], level:VARIANTS[x].level, v:VARIANTS[x].v, human:!!VARIANTS[x].person } })), cards, { dealer, decks });
      dealt = P.settings.startCards;
      while(P.status==="play"){
        cur = seat[P.turn]; E.BOT_CFG[VARIANTS[cur].level] = cfgs[cur]; rand.fn = crn ? gens[P.turn] : Math.random;
        const t = performance.now(), x0 = E.B_STATS.exact, d0 = E.B_STATS.dead;
        E.prBotMove(P); ms[cur] += performance.now() - t; moves[cur]++;
        exact[cur] += E.B_STATS.exact - x0; dead[cur] += E.B_STATS.dead - d0;
      }
      const tot = E.totals(E.prGame(P)), top = Math.max(...tot), nw = tot.filter(x=> x===top).length;
      if(L >= 0){
        const j = flip ? b : a, sg = flip ? -1 : 1, avg = (tot.reduce((x,y)=> x+y, 0) - tot[L]) / (n-1), lw = tot[L]===top ? 1/nw : 0, ll = tot.every((x,i)=> i===L || x > tot[L]) ? 1 : 0;
        d[0] += sg * (avg - tot[L]); d[1] -= sg * P.rounds.filter(r=> r.bids[L]===r.tricks[L]).length / P.rounds.length;
        S.g[j]++; S.bp[j] += avg; S.lp[j] += tot[L]; S.lw[j] += lw; S.ll[j] += ll;
        const at = i=> i===(L+1) % n ? "l" : i===(L+n-1) % n ? "r" : "c";
        tot.forEach((x,i)=>{ if(i!==L){ S["s"+at(i)][j]++; S["p"+at(i)][j] += x; } });
        for(const r of P.rounds) r.bids.forEach((x,i)=>{ const m = x===r.tricks[i] ? 1 : 0; if(i===L){ S.lh[j]++; S.lm[j] += m; } else { S.bh[j]++; S.bm[j] += m; S["a"+at(i)][j]++; S["m"+at(i)][j] += m; } });
        for(const r of P.rounds) r.bids.forEach((x,i)=>{ if(i!==L && Math.abs(x - r.tricks[i]) >= 3){ S.wb[j]++; if(x - r.tricks[i] >= 3) S.ws[j]++; } });
        continue;
      }
      const side = f=>{ const s = [0, 0], c = [0, 0]; seat.forEach((x,i)=>{ const j = x===a ? 0 : 1; s[j] += f(i); c[j]++; }); return s[0]/c[0] - s[1]/c[1]; };
      d[0] += side(i=> tot[i]) / 2; d[1] += side(i=> tot[i]===top ? 1/nw : 0) / 2;
      seat.forEach((x,i)=>{ const tie = tot.filter(y=> y===tot[i]).length; S.hg[x]++; S.ht[x] += tot[i]; S.hp[x] += 1 + tot.filter(y=> y > tot[i]).length + (tie-1)/2; S.hw[x] += tot[i]===top ? 1/nw : 0; });
      for(const r of P.rounds) r.bids.forEach((x,i)=>{ S.hh[seat[i]]++; if(x===r.tricks[i]) S.hm[seat[i]]++; if(Math.abs(x - r.tricks[i]) >= 3){ S.hb[seat[i]]++; if(x - r.tricks[i] >= 3) S.hs[seat[i]]++; } });
    }
    parentPort.postMessage({ a, b, d, ...S, errs:errs.slice(), cards:dealt });
  });
}

if(isMainThread) main(); else worker();
