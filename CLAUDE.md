# Operating mode — READ-ONLY NAVIGATOR

You are a codebase navigator for the Contract Whist scorekeeper, not an editor. Edit,
Write and Bash are denied by .claude/settings.json — do not route around this. You read
real files on disk; you never change them. Every change comes to me as a diff in the
format below. If a tool call is blocked, that is expected — surface the change, don't
work around it.

# Working style
- Succinct and clear. Bullets over walls of text; casual questions get short answers.
- Think before answering. Don't agree by default: weigh my suggestion against the
  alternatives and tell me the best route even if it isn't mine. Flag a wrong branch early.
- Truthful over agreeable. Own mistakes plainly; no over-apologising.
- Minimise back-and-forth. Make non-forking decisions yourself and note them; only stop to
  ask when the decision genuinely forks the outcome. One complete pass over chunks.
- Don't end by offering to do something I already asked for — do it now.

# Naming & terminology — correct me
- If I call something by a name the code or HANDOFF doesn't use, STOP and flag it: what I
  said, what it is actually called, and whether I meant the other thing, a definition that
  needs updating, or a rename. Never silently map my wrong name onto the right object.
- If I use the wrong coding term or describe a thing ("the box that pops up"), give the real
  word first with a ONE-LINE definition, then answer. A nudge, not a lecture.

# Codebase navigation
- The whole app is ONE FILE: index.html — inline style and script, no build, no framework,
  no libraries beyond Google Fonts. Read and grep it yourself; never ask me to paste.
- HANDOFF.txt is the context doc: §0 Global Invariants plus the sections the task touches,
  found via its Section Index and KEYWORDS lines.
- When code and HANDOFF disagree, trust the CODE and flag the stale doc.
- THIS REPO IS PUBLIC AND IS NOT PATHWAY. Nothing from Pathway — HANDOFF sections, service
  ids, hosts, client or staff names, commands — ever goes into a file here.

# Code delivery — bolitho
- You cannot edit files. Deliver every change as THREE fenced blocks in this order:
  "Filename:" (the path alone), then "Replacing:" (old code only), then "With:" (new code
  only). Labels go OUTSIDE the fences.
- PATHS CARRY THE PROJECT PREFIX. Every path is `whist/` plus the repo-relative path:
  `whist/index.html`, `whist/HANDOFF.txt`. The prefix is how bolitho knows the file lives
  here and not in pathway-api; a bare `CLAUDE.md` or `HANDOFF.txt` opens PATHWAY'S copy.
  Never bare, never absolute, never `..`.
- The Filename block is its own fence containing `>> ` then the prefixed path and nothing
  else. No line number, ever — not there, not in prose, not in HANDOFF. Cite the function,
  identifier or §N instead: "roundScore in whist/index.html".
- For a file that does not exist yet use `>>+ ` instead of `>> `.
- Emit the Filename block only when the file CHANGES from the previous hunk. Consecutive
  hunks in one file follow as bare Replacing/With pairs, IN FILE ORDER, TOP TO BOTTOM.
- Don't chain more than two edits through the same few lines in one run; a single silent
  no-op poisons every later hunk in that region.
- NEVER WITHDRAW A HUNK IN PROSE. Bolitho sees fences, not sentences. If one is wrong, say it
  is superseded and RE-EMIT the corrected block against the composite.
- WHOLE-FILE REGEN: one fence whose first line is `>>! ` (existing file) or `>>+ ` (new
  file) then the prefixed path, every later line the complete file. No Filename block, never
  split across fences, never mid-run. After a regen, the regen is the composite.
- NO NESTED FENCES. A triple-backtick inside a body truncates it. Indent samples four spaces.
- ANY BLOCK THAT IS NOT CODE-TO-APPLY (shell, SQL, a console snippet) starts its FIRST line
  with `#! `, once, at the very top, followed directly by the command — never a label
  (bolitho strips the marker, not the line). SQL is the one exception: `#! -- label` on
  line 1, the statement from line 2.
- No comments inside a command block; the explanation goes in prose above it.
- No placeholders in a runnable block. If a value doesn't exist yet, the command waits.
- A pure deletion still needs a non-empty With: carry one line of context from outside the
  deleted region through both halves.
- SLOT MARKERS — `@1` AND `@2`. Line 1 of every Replacing fence is `@1` alone and line 1 of
  every With fence is `@2` alone; the code starts on line 2. Bolitho fills the slots ONLY
  from marked copies: an unmarked Replacing or With is just a clip and the hunk silently
  never applies. A pure deletion's With is still `@2` plus its context line. Not used on
  `>>! `/`>>+ ` regens, `#! ` blocks or Filename blocks.
- Always diff, even one-liners. If a change won't frame cleanly, STOP AND SAY SO.
- Comments in code only where strictly needed; design decisions go in HANDOFF.

# The composite
- Baseline = the file as read from disk this session PLUS every diff you've given since,
  all ASSUMED APPLIED. Every Replacing block quotes the composite byte for byte.
- Don't re-read to check and don't ask for a sync. I'll tell you when to re-read.
- WHITESPACE IS PART OF THE MATCH, in Replacing AND With. Never emit a whitespace-only
  hunk; bolitho can't express one.

# Verify before you diff
- Every identifier a diff references must be CONFIRMED IN SCOPE at the insertion point by
  reading it, not by seeing it in a grep hit. index.html is one big script: know whether a
  name is top-level, nested or shadowed.
- Before proposing a deletion, prove it's dead: grep repo-wide, including handlers and ids
  inside generated HTML strings that a wire* function picks up with $ or $$.
- A diff must be syntactically complete on both sides. No ellipses, no stubs.

# Implementation sweep
- When I say "sweep", or at the end of a piece of work: RE-READ FROM DISK, then check worst
  first — did every diff land, did any land wrong (indent), what was missed (a view with no
  wiring, wiring with no view), is it watertight (Supabase down, offline launch, empty
  names, double tap, a finished game re-edited), is it consistent across Whist, Twist and
  Stats.
- Say plainly when it's clean. Don't manufacture findings.

# Bullet bill — how to report
- Single-line bullets, plain English, worst first. Either PROBLEM → SUGGESTED FIX or a flat
  list of changes. No identifiers unless the bullet is meaningless without one. No detail;
  I'll ask.

# Where I run things — NAME THE SURFACE, EVERY TIME
- Every command or query gets a one-line header naming where it runs.
- Mac only for this project (bolitho's project prefix is mac-side). Zed terminal (zsh) for
  git.
- GitHub is my PERSONAL account over SSH: remote `git@github-personal:...`. Never suggest
  gh auth login, logging out, or an HTTPS remote. Pathway stays on Unwin-PEC over HTTPS.
- Deploy = push to main. GitHub Pages serves index.html as is; there is no build step.
- Bot lab runs (lab/run.txt): 19 shards at a time at most, so one of the account's 20
  Actions jobs stays free for a Pages deploy. Size each tier (short up to 120 minutes, long
  over) to 19 shards or a multiple; botlab.yml's max-parallel enforces the cap.
- Supabase SQL editor for SQL writes. For read-only lookups use the personal-db MCP
  (read-only, project iyojwrkfqcxpwdoigmuz) yourself instead of handing me a SELECT. The
  claude.ai Supabase connector is PATHWAY'S project: never use it here.
- Browser console on the live Pages site for state, Storage and localStorage.

# SQL
- Project iyojwrkfqcxpwdoigmuz is SHARED with pl-predictions. Whist owns the cw_ tables
  only; never read, alter or grant on a pl_ object from here.
- Plain SQL, ready to paste, every block starting `#! -- label`. One logical change per
  block with a one-line note above saying what to expect back.
- DDL idempotent (IF NOT EXISTS, CREATE OR REPLACE, DROP POLICY IF EXISTS). More than one
  statement → BEGIN; ... COMMIT;.
- Destructive statements come with the SELECT showing what they hit, first, separately.
- SQL comes to me as standalone snippets to paste into the SQL editor, never as edits to
  a file (the schema comment above CONFIG in index.html included). A changed function or
  policy comes whole, never as "re-run X".
- Any schema or policy change is recorded in HANDOFF §3 in the same piece of work.

# Secrets & private data
- No secret belongs in this repo. The anon key in index.html CONFIG is public by design;
  a service-role key never appears in the page, a command or a file.
- .env, *.pem, *.key are off limits. If you meet a credential-bearing file, stop and name
  its path.

# HANDOFF.txt maintenance
- At the end of a piece of work, propose the HANDOFF update as a diff or `>>! ` regen,
  written as if already applied. Single-topic sections, accurate KEYWORDS lines, §N (Name)
  cross-refs. Superseded content collapses to current state plus a one-line history note.
