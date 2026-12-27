# Boardgame Platform & Brass: Birmingham Implementation Plan

> **For agentic workers:** Implemented via Orca multi-agent orchestration (Claude / Codex / Antigravity) across isolated Git worktrees, with mandatory cross-agent review and verification before each milestone merge to `main`. On Windows PowerShell, ALWAYS use `npm.cmd` and `npx.cmd` instead of `npm` / `npx`.

**Goal:** Deliver an extensible TypeScript multiplayer web boardgame platform (`hugeson0235/boardgame`) with a 100% rulebook-faithful **Brass: Birmingham** implementation (2–4P, Canal + Rail + Introductory variant, Day/Night interactive SVG board, KR/EN i18n, Google OAuth + local auth, Drizzle SQLite/PG, Ranked/Casual/Spectator online play, Hotseat, Replay & Sandbox Editor, Docker Compose).

**Architecture:** `npm workspaces` TypeScript monorepo split into `packages/platform-core` (plugin contracts, PRNG, event-sourcing, replay/branch), `packages/game-brass-birmingham` (pure zero-I/O rules engine + verified dataset + redaction), `apps/server` (Fastify + `ws` + Drizzle `node:sqlite`/PG + Google OAuth 2.0 + local auth), `apps/web` (React 19 + Vite + Tailwind + Zustand + custom SVG board), and `tests/e2e` (Playwright).

**Tech Stack:** TypeScript 5.8+, Node 26 (`node:sqlite`, `node:crypto`), Fastify 5, `ws`, Drizzle ORM, React 19, Vite 6, Tailwind CSS 4, Zustand 5, Vitest 3, Playwright.

**Spec:** [2026-12-28-boardgame-platform-brass-birmingham-design.md](../specs/2026-12-28-boardgame-platform-brass-birmingham-design.md)

## Global Constraints

- On Windows PowerShell, always invoke `npm.cmd` and `npx.cmd` (never bare `npm`/`npx`).
- Pure rules engine (`packages/platform-core` & `packages/game-brass-birmingham`) must have ZERO DOM, Node `fs`, or network imports so it runs identically in Node server and browser.
- Every Brass: Birmingham constant (20 cities, 2 farm breweries, 5 merchants, 39 links, 9 merchant tiles, 64+8 cards, 45 tiles/player, progress track 0–99, markets) MUST match Spec Section 3 verbatim.
- UI defaults to Korean using official BoardM terminology (`방직소`, `탄광`, `제철소`, `제조 공장`, `도예 공방`, `양조장`, `재건설`, `양조장 단지`, `운하 시대`, `철도 시대`, `첫 플레이 게임`), with live English toggle and bilingual location/card names.
- Never leak private opponent hand cards, draw deck order, or face-down initial discard cards in `projectState` for online players or spectators.
- Google OAuth must work when `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` are provided, AND the server must boot and allow full email/password + guest functionality when those env vars are unset.

## Review Focus

1. **Multi-source / Equidistant Resource Resolution & Partial Failure**: Building/Networking/Selling when two Coal Mines are equidistant, when a single Coal Mine has 1 cube left and 2 are needed (spilling to next closest mine or market), or when Double Rail requires 1 coal per sequential link + 1 brewery beer connected to the 2nd link (never merchant beer) — must fail atomically with zero state mutation if unaffordable.
2. **Canal→Rail Transition & Edge Rules**: End-of-Canal income IS collected (unlike End-of-Rail / Introductory end); all Level 1 tiles on board are removed (including Level 1 Pottery), yet Level 1 Pottery remains buildable in Rail Era while other Level 1 tiles require Develop; face-down initial discard cards flip face-up before Rail Era deck shuffle; 3-way Kidderminster–Worcester–Farm South link scores all 3 adjacent locations.
3. **Gloucester Free Develop & Negative Income Shortfall**: Consuming Gloucester Merchant Beer during a multi-tile Sell grants 1 free Develop (player picks which industry, no iron spent, lightbulb Pottery I & III forbidden); negative income shortfall forces half-price (floor) tile demolition strictly until payable (cannot oversell) or 1 VP/£1 loss if 0 tiles remain.
4. **Online Security & Secret Redaction**: WebSocket broadcasts must project state individually per socket; Ranked rooms reject Undo and guests, update Elo atomically once on game completion; Casual rooms handle Undo votes cleanly by replaying the event-sourced log to `seq - 1`.
5. **Visual & Interaction Integrity**: SVG board must render cleanly in both Day & Night modes without clipped text, overlapping badges, or unreachable buttons on desktop (`1440x900`) and compact laptop (`1280x720`), with smooth pan/zoom and clear legal-slot highlights.

---

### Task 1: Repository & Monorepo Foundation (Owner: Coordinator / Antigravity)
**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore`, `.env.example`
- Create: `packages/platform-core/package.json`, `packages/platform-core/tsconfig.json`, `packages/platform-core/src/index.ts` (locked contract types!)
- Create: `packages/game-brass-birmingham/package.json`, `packages/game-brass-birmingham/tsconfig.json`, `packages/game-brass-birmingham/src/index.ts` (stub exports)
- Create: `apps/server/package.json`, `apps/server/tsconfig.json`
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`
- Verification: `npm.cmd install` succeeds cleanly; `npm.cmd run typecheck` exits 0; initial commit pushed to `origin/main`; repo registered in Orca (`orca repo add`).

### Task 2: Platform Core & Brass: Birmingham Pure Rules Engine (Owner: Codex Worker)
**Files:**
- Implement: `packages/platform-core/src/{types.ts,prng.ts,replay.ts,registry.ts,index.ts}`
- Implement: `packages/game-brass-birmingham/src/data/{board.ts,cards.ts,tiles.ts,merchants.ts,markets.ts,income.ts,characters.ts,i18n.ts}`
- Implement: `packages/game-brass-birmingham/src/engine/{types.ts,network.ts,resources.ts,setup.ts,actions.ts,scoring.ts,redaction.ts,sandbox.ts,legal.ts,definition.ts}`
- Implement: `packages/game-brass-birmingham/src/index.ts`
- Tests: `packages/platform-core/test/replay.test.ts` and `packages/game-brass-birmingham/test/{static-data.test.ts,setup-and-deck.test.ts,build-and-overbuild.test.ts,network-and-rail.test.ts,sell-and-merchants.test.ts,develop-loan-scout-pass.test.ts,end-of-round-and-era.test.ts,introductory-and-shortfall.test.ts,redaction-and-replay.test.ts}`
- Verification: `npm.cmd run test -w @boardgame/platform-core` and `npm.cmd run test -w @boardgame/game-brass-birmingham` pass with 0 failures; `npm.cmd run typecheck` passes.

### Task 3: Server — Auth (Google OAuth + Local), Drizzle DB, Ranked/Casual WS Rooms & Replay API (Owner: Claude Worker)
**Files:**
- Implement: `apps/server/src/config.ts`, `apps/server/src/db/{schema.ts,client.ts,migrate.ts,repositories.ts}`
- Implement: `apps/server/src/auth/{password.ts,session.ts,google.ts,routes.ts}`
- Implement: `apps/server/src/rooms/{manager.ts,ws.ts,routes.ts,elo.ts}`
- Implement: `apps/server/src/matches/routes.ts`
- Implement: `apps/server/src/app.ts`, `apps/server/src/index.ts`
- Tests: `apps/server/test/{auth.test.ts,rooms-and-ws.test.ts,ranked-casual-undo.test.ts,replay-and-stats.test.ts}`
- Verification: `npm.cmd run test -w @boardgame/server` passes with 0 failures; `npm.cmd run typecheck` passes.

### Task 4: Cross-Review #1 & Milestone Integration (Owner: Antigravity + Claude/Codex Cross-Review)
- Dispatch Claude to audit Codex's Brass: Birmingham rules engine against Spec Section 3 & all 20 rulebook edge cases.
- Dispatch Codex to audit Claude's Server auth, Google OAuth CSRF handling, SQLite/Drizzle persistence, WS redaction, and Ranked/Casual invariants.
- Fix any findings, merge both branches into `main`, verify full workspace tests, commit & push to `origin/main`.

### Task 5: Web App Shell, i18n, Auth/Lobby/History & Interactive Day/Night SVG Board + Player Mat (Owner: Claude Worker)
**Files:**
- Implement: `apps/web/src/i18n/{index.ts,ko.ts,en.ts}`
- Implement: `apps/web/src/api/{client.ts,ws.ts}`
- Implement: `apps/web/src/store/{authStore.ts,gameStore.ts,uiStore.ts}`
- Implement: `apps/web/src/pages/{LobbyPage.tsx,AuthModal.tsx,RoomLobbyPage.tsx,GamePage.tsx,HistoryPage.tsx,LeaderboardPage.tsx}`
- Implement: `apps/web/src/components/board/{WestMidlandsBoard.tsx,boardLayout.ts,CityNode.tsx,LinkLayer.tsx,MerchantStation.tsx,MarketPanel.tsx,ProgressTrack.tsx,TurnOrderTrack.tsx}`
- Implement: `apps/web/src/components/game/{PlayerMatPanel.tsx,HandBar.tsx,ActionWizard.tsx,ResourcePickerPopover.tsx,GloucesterDevelopModal.tsx,ShortfallModal.tsx,ScoreBreakdownModal.tsx}`
- Verification: `npm.cmd run build -w @boardgame/web` and `npm.cmd run typecheck` pass.

### Task 6: Hotseat Privacy Curtain, Replay Timeline & Branching, Full Sandbox Editor & Playwright E2E Suite (Owner: Codex Worker)
**Files:**
- Implement: `apps/web/src/components/game/{HotseatCurtain.tsx,ReplayScrubber.tsx,SandboxEditorPanel.tsx,UndoVoteBanner.tsx,RulebookTooltip.tsx}`
- Implement: `tests/e2e/{playwright.config.ts,hotseat-gameplay.spec.ts,online-ranked-casual.spec.ts,sandbox-and-replay.spec.ts,visual-audit.spec.ts}`
- Verification: All Playwright E2E tests pass against live server + web build, capturing screenshots for Day/Night, KR/EN, Lobby, Player Mat, Sandbox Editor, and Replay views.

### Task 7: Final Integration, Visual Audit, Docker Compose & Push (Owner: Antigravity Coordinator)
- Merge Task 5 & Task 6 into `main`, resolve any integration seams.
- Inspect every Playwright visual screenshot directly using `read_file` and fix any visual polish defects.
- Create `Dockerfile`, `docker-compose.yml`, and comprehensive `README.md`.
- Run full fresh verification: `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test`, Playwright E2E suite, and Docker config validation.
- Final clean commit & push to `origin/main`.
