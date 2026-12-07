# AGENTS.md

SuSy Factory Flow: a production-chain planner for Supersymmetry (GregTech CEu +
GCYM + SuSy-Core), live at https://susy-factory-flow-351335628256.europe-west1.run.app.
Next.js App Router, TypeScript strict, Tailwind, React Flow, Zustand, Zod, Vitest.

This file is the always-loaded core. Each area keeps its own rules in a `CLAUDE.md`
beside its code, which Claude Code loads when you open files there. Read the area file
before changing that area; it names the tests that pin its behaviour.

| Area | Notes |
|---|---|
| Board: cards, drawers, boards, wires, routing, arrange, board perf | `src/components/flow/CLAUDE.md` |
| App UI: interface scale, compact mode, recipe search, inspector, sounds | `src/components/CLAUDE.md` |
| Pool worksheet | `src/components/pool/CLAUDE.md` |
| Solver: LP books, Build/Solve/Pool, drawers, shared machines, verdicts | `src/lib/solver/CLAUDE.md` |
| Machine math: overclocks, parallels, curated machine table, special machines | `src/lib/machines/CLAUDE.md` |
| Domain model: resources, cells vs fluids, oredict context, sections, boards | `src/lib/model/CLAUDE.md` |
| Power generation | `src/lib/power/CLAUDE.md` |
| Designs, tabs, saving, account sync, plan import/export, public view | `src/store/CLAUDE.md` |
| Server, recipe API, Supabase | `src/lib/server/CLAUDE.md` |
| Dataset pipeline: export, normalize, rebuild, publish | `tools/dataset-pipeline/CLAUDE.md` |

Longer references, read on demand: `docs/solver-equations.md` (solver doctrine),
`docs/susy-machines-audit.md` (SuSy/GTCEu/GCYM machine rules), `docs/COMMUNITY.md`.

## Commands

```bash
npm run dev          # http://localhost:3000
npm run typecheck
npm run test         # full vitest suite, must be green
```

Scratch harnesses are `*.local.test.ts` (excluded from the suite); run one with
`npx vitest run <file> --config vitest.local.config.ts`.

## Working rules

- `main` is the only working branch; never start another. Commit and push finished work
  unless told otherwise. Never reset or revert changes you did not make. Unmerged
  experiments survive as `archive/*` tags.
- Push only to `origin` (`SymmetricDevs/susy-factory-flow`).
- CI runs typecheck, the full suite and a Chromium/Firefox icon-sizing check on every PR
  and push to main. No tolerated failures. A test that pins player-facing copy changes in
  the same commit as the copy.
- Nothing generated goes in the repo root. Screenshots, probe scripts, captures and logs go
  in the session scratchpad or `scratch/` (gitignored). Delete screenshots once you have
  looked at them.
- Check UI changes in the real app with Playwright; unit tests cannot see routing,
  layering or hover. Board performance changes need a before/after profile.
- Comments state the rule and why. No dates, names or "used to" stories; git has those.

## Player-facing copy

- Plain and short: the number, the rule, the consequence. No quips, no internal jargon,
  no em dashes.
- Recipes are read-only in the UI. No manual recipe editing unless asked.

## Releases and deploys

- Deploy only when explicitly told to, once per instruction. Pushing `main` deploys
  nothing unless configured for the target environment.
- `APP_VERSION` in `src/lib/version.ts` is bumped once per release: minor if the release
  carries features, patch if only fixes. Check `/api/version` to confirm what is deployed.
- Every release has an entry in `src/lib/changelog.ts`: concrete bullets about what
  changed for players. Players open it from the header's version chip (unread dot, stamp
  `changelog-read.v1`); nothing opens by itself. Shift-click the chip for the dev menu.
- After a dataset publish, check the live manifest and the published gzip, not just local
  output.

## Production

- Deployed via Next.js (`Dockerfile` / Cloud Run), with versioned Supersymmetry datasets
  under `public/datasets/susy` (or hosted manifest URL).
- The server prewarms datasets on start when `SUSY_PREWARM_ON_STARTUP=1`
  (`src/instrumentation.ts`). A slow first API call means prewarm or startup regressed;
  do not make the client wait longer.
- Only Supersymmetry datasets are supported.

## Invariants across the app

- Raw exporter data is normalized by the pipeline before UI or solver code sees it.
  Prefer exported HEI/runtime data over hand-written tables and broad fallbacks.
- Board performance is a requirement: no DOM measurement per edge or per frame, nothing
  O(nodes x edges) per frame, hover never rebuilds the board.
- Every plan that arrives (import, paste, link, community copy) opens as a NEW design.
  Nothing overwrites the open design; no app path calls `setProject`.
- Display dials (rate units, power display) repaint numbers only. They never re-solve.
- A setting with no visible control must never be persisted: players get stuck in it,
  and a `finally` that restores it is not a durable undo.

## Probing the real app

- Playwright (`playwright-core` is a devDependency), always headless: a headed run takes
  over the owner's screen. Use `waitUntil: "load"`. Write probes into `scratch/probes/`.
- A hidden browser pane never fires `requestAnimationFrame`; shim it. A fresh profile
  lands on the Welcome tab. Production has no `window.__susyFlow`.
- The board pane is a million px square under the scroll camera: aim at the `.react-flow`
  wrapper's box. Tooltips move `title` to `data-tip-title`.
- Compare against old behaviour with `git worktree add` at that commit. A worktree needs
  its own `npm install`: never junction `node_modules` into one (Turbopack crashes, and
  `git worktree remove --force` follows the junction and empties the main repo's
  `node_modules`). Diff exported plans rather than trusting "same board" by eye.
- Measure performance on `next start` with `SUSY_PREWARM_ON_STARTUP=1`, after prewarm,
  not on the dev server.
