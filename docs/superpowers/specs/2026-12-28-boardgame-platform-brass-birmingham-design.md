# Boardgame Platform & Brass: Birmingham — Design Specification

**Date:** 2026-12-28  
**Repository:** `https://github.com/hugeson0235/boardgame`  
**Local Path:** `C:\Users\Seungho\Desktop\Seungho\boardgame`  
**Status:** Approved (Approach A confirmed; autonomous end-to-end execution authorized)

---

## 1. Intent, Goals, Non-Goals & Anti-Goals

### Intent & Why
Build an extensible, production-grade multiplayer web boardgame platform (`boardgame`) with **Brass: Birmingham** as its flagship Game #1 module. The implementation must adhere 100% faithfully to both the official English highlighted rulebook (`Brass-Birmingham-Rulebook-2018.11.20-highlights.pdf`) and official Korean BoardM rulebook (`Brass_Birmingham_Rule_KR.pdf`), while offering a rich tabletop-grade visual experience, real-time online play with accounts and match history, local hotseat, live spectators, and a full event-sourced replay/sandbox toolkit.

### Goals
1. **Extensible Multi-Game Platform Core (`packages/platform-core`)**: Clean plugin contract (`GameDefinition`) supporting game metadata, deterministic PRNG, immutable event-sourced action logs, time-travel replay & branching, player/spectator secret-state projection, and pluggable game registry.
2. **100% Faithful Brass: Birmingham Rules Engine (`packages/game-brass-birmingham`)**:
   - 2, 3, and 4 player official setups (40/54/64 cards, 5/7/9 merchant tiles, 10/9/8 rounds per era).
   - Canal Era (1770–1830) and Rail Era (1830–1870) + **Introductory Game (첫 플레이 게임)** 1-era variant.
   - All 6 actions (Build, Network, Develop, Sell, Loan, Scout) + Pass, Overbuilding, Market Coal/Iron auto-sales, Resource Consumption (Coal/Iron/Beer), Merchant Beer Bonuses (including interactive Gloucester free Develop), Farm Breweries (including 3-way Kidderminster–Worcester–Farm South link), Pottery Lightbulb icons, Level 1 Pottery Rail-Era exception, Negative Income Shortfall tile demolition, End-of-Round turn order & income, End-of-Era scoring & maintenance, Tie-breakers.
   - All 8 historical characters with official Korean/English names.
3. **Full Web Platform Backend (`apps/server`)**:
   - **Authentication**: Google OAuth 2.0 + Email/Password registration & login (Node `crypto.scrypt` password hashing + HTTP-only signed session cookies) + frictionless Local/Guest mode. Works cleanly without Google OAuth keys configured (graceful env detection).
   - **Database**: Drizzle ORM backed by Node 26 built-in `node:sqlite` (zero native C++ compile risk on Windows/Linux) with PostgreSQL-compatible schema & Docker Compose support. Stores users, OAuth identities, rooms, finished/active matches, player match stats/win-rate/Elo, and full event-sourced replay logs.
   - **Real-time Multiplayer (`ws`)**: Authoritative server-side rules execution, secret-state redaction per player and spectator, **Ranked/Official** rooms (no Undo, hidden hands, stats/Elo/replay recorded) vs **Casual/Practice** rooms (Undo voting/host revert, disconnect/reconnect/pause, sandbox export/branch), live **Spectator mode**.
4. **Interactive Victorian Web Client (`apps/web`)**:
   - **i18n**: Korean default (official BoardM terminology) + English instant toggle; bilingual city/card display (e.g., `Birmingham 버밍엄`).
   - **Custom Interactive SVG West Midlands Map**: Handcrafted stylized board with **Day (낮) & Night (밤) toggleable themes**, smooth pan & zoom, clickable cities/slots/links/merchants, legal-move highlighting, animated tokens/cubes/barrels, Coal & Iron Markets, Progress Track (0–99 with -10..+30 income levels), Turn Order Track with spent money stacks.
   - **Hybrid Guided UX**: Supports both Card → Action → Target and direct Board Click → Card/Action flows; live cost/income preview before commit; automatic resource consumption when only 1 legal source exists and interactive on-board source picker popover when multiple legal sources exist (e.g., equidistant Coal Mines, own Brewery vs opponent Brewery vs Merchant Beer).
   - **Interactive Player Mat**: Full 45-tile player mat with stack depths, costs, resources, VP, income, link icons, era locks, and Pottery lightbulb icons; inspectable for all players.
   - **Hotseat, Replay & Sandbox**: Hotseat turn privacy curtain (toggleable), event-sourced Replay Timeline Scrubber (step backward/forward to any action, branch into Sandbox at any turn), Sandbox State Editor (jump to Rail Era, edit money/income/market/board tiles/links/cards/breweries, JSON export/import).
5. **Packaging & Verification**:
   - One-command local dev (`npm.cmd run dev`), production build, `Dockerfile` + `docker-compose.yml`.
   - Exhaustive Vitest unit & rulebook-edge-case test suite, REST + WebSocket multiplayer integration tests, and Playwright E2E + visual screenshot verification across Day/Night & KR/EN views.

### Non-Goals
- AI / Bot players (explicitly excluded in user requirements).
- Second board game implementation beyond the extensible platform registry (Brass: Birmingham is Game #1; platform architecture cleanly enables Game #2+).
- External cloud vendor lock-in (no mandatory Supabase/Firebase/Auth0 accounts).

### Anti-Goals
- Never duplicate rule validation between server and client — both MUST execute `packages/game-brass-birmingham`.
- Never leak hidden hands, draw deck order, or face-down initial discard cards over WebSockets to opponents or spectators.
- Never approximate or guess Brass: Birmingham component numbers (costs, VP, income, links, slots, cards, merchants) — every single constant is pinned in Section 3 below.

---

## 2. Approaches Considered & Selected Architecture

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **A (Selected)** | **TypeScript Monorepo (`npm workspaces`) + Shared Pure Engine + Fastify/`ws` + React/Vite/Tailwind/SVG + Drizzle (`node:sqlite` + PG parity)** | Zero rule duplication across server & browser; single HTTP+WS process simplifies cookies/OAuth/Docker; clean module boundaries ideal for parallel Claude/Codex/Antigravity workers. Requires discipline to keep `platform-core` lean. | **Selected by user** |
| **B** | Next.js App Router + Auth.js + Prisma + Separate Socket.IO server | Out-of-the-box Auth.js boilerplate, but splits HTTP & WS into 2 runtimes, complicates cookie/session sharing and Docker, heavier for a canvas/SVG SPA. | Rejected |
| **C** | `boardgame.io` framework + custom Auth/DB wrapper | Fast initial sync, but stale React 19/TS compatibility and poor fit for multi-step Brass transactions, Ranked/Casual undo policies, and arbitrary Sandbox editing. | Rejected |

### Monorepo Layout
```text
boardgame/
├── package.json                        # npm workspaces root + dev/build/test scripts
├── tsconfig.base.json
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── docs/superpowers/
│   ├── specs/2026-12-28-boardgame-platform-brass-birmingham-design.md
│   └── plans/2026-12-28-boardgame-platform-brass-birmingham.md
├── packages/
│   ├── platform-core/                  # Extensible multi-game interfaces, PRNG, event-sourcing, replay/branch, registry
│   └── game-brass-birmingham/          # Pure Brass: Birmingham data, rules engine, legal-move queries, redaction, tests
├── apps/
│   ├── server/                         # Fastify REST, Google OAuth 2.0, local auth, Drizzle DB, WS room runtime, tests
│   └── web/                            # React 19 + Vite + Tailwind + Zustand + custom SVG board + lobby/auth/replay/sandbox
└── tests/
    └── e2e/                            # Playwright E2E + visual regression screenshots
```

---

## 3. Canonical Brass: Birmingham Data Specification (100% Verified)

Every number below is cross-verified directly against the official Roxley rulebook PDF (`Brass-Birmingham-Rulebook-2018.11.20-highlights.pdf`), BoardM Korean rulebook PDF (`Brass_Birmingham_Rule_KR.pdf`), and final published Roxley retail/TTS component scans.

### 3.1 Board Topology — 20 Named Cities + 2 Farm Breweries + 5 Merchants

#### Named Cities (20) & Banner Regions
Banner color controls which Location cards enter the draw deck (2P removes `teal` + `blue`; 3P removes `teal`; 4P uses all). **Players may still build in any location on the board in 2P/3P games.**

| ID | EN Name | KR Name (보드엠) | Banner Region | Min Players (Card) | Industry Slots (official order; single-icon preferred when building) |
|---|---|---|---|---|---|
| `belper` | Belper | 벨퍼 | `teal` (Derbyshire) | 4 | `[cotton, manufacturer]`, `[coal]`, `[pottery]` |
| `derby` | Derby | 더비 | `teal` (Derbyshire) | 4 | `[cotton, brewery]`, `[cotton, manufacturer]`, `[iron]` |
| `leek` | Leek | 리크 | `blue` (Staffordshire) | 3 | `[cotton, manufacturer]`, `[cotton, coal]` |
| `stoke-on-trent` | Stoke-on-Trent | 스토크온트렌트 | `blue` (Staffordshire) | 3 | `[cotton, manufacturer]`, `[pottery, iron]`, `[manufacturer]` |
| `stone` | Stone | 스톤 | `blue` (Staffordshire) | 3 | `[cotton, brewery]`, `[manufacturer, coal]` |
| `uttoxeter` | Uttoxeter | 어톡시터 | `blue` (Staffordshire) | 3 (1 card 3+, 1 card 4+) | `[manufacturer, brewery]`, `[cotton, brewery]` |
| `stafford` | Stafford | 스태퍼드 | `red` (Midlands) | 2 | `[manufacturer, brewery]`, `[pottery]` |
| `burton-on-trent` | Burton-on-Trent | 버튼온트렌트 | `red` (Midlands) | 2 | `[manufacturer, coal]`, `[brewery]` |
| `cannock` | Cannock | 캐넉 | `red` (Midlands) | 2 | `[manufacturer, coal]`, `[coal]` |
| `tamworth` | Tamworth | 탬워스 | `red` (Midlands) | 2 | `[cotton, coal]`, `[cotton, coal]` |
| `walsall` | Walsall | 월솔 | `red` (Midlands) | 2 | `[iron, manufacturer]`, `[manufacturer, brewery]` |
| `wolverhampton` | Wolverhampton | 울버햄프턴 | `brown` (Black Country) | 2 | `[manufacturer]`, `[manufacturer, coal]` |
| `coalbrookdale` | Coalbrookdale | 콜브룩데일 | `brown` (Black Country) | 2 | `[iron, brewery]`, `[iron]`, `[coal]` |
| `dudley` | Dudley | 더들리 | `brown` (Black Country) | 2 | `[coal]`, `[iron]` |
| `kidderminster` | Kidderminster | 키더민스터 | `brown` (Black Country) | 2 | `[cotton, coal]`, `[cotton]` |
| `worcester` | Worcester | 우스터 | `brown` (Black Country) | 2 | `[cotton]`, `[cotton]` |
| `birmingham` | Birmingham | 버밍엄 | `purple` (Birmingham) | 2 | `[cotton, manufacturer]`, `[manufacturer]`, `[iron]`, `[manufacturer]` |
| `coventry` | Coventry | 코번트리 | `purple` (Birmingham) | 2 | `[pottery]`, `[manufacturer, coal]`, `[iron, manufacturer]` |
| `nuneaton` | Nuneaton | 너니턴 | `purple` (Birmingham) | 2 | `[manufacturer, brewery]`, `[cotton, coal]` |
| `redditch` | Redditch | 레디치 | `purple` (Birmingham) | 2 | `[manufacturer, coal]`, `[iron]` |

#### Unnamed Farm Breweries (2)
- `farm-north` (북부 양조장 단지 / Farm Brewery North): 1 `[brewery]` slot. Connected via dedicated link to `cannock`.
- `farm-south` (남부 양조장 단지 / Farm Brewery South): 1 `[brewery]` slot. Connected automatically via the **3-way link** between `kidderminster` and `worcester` (no separate link exists or may be built).
- **Rule:** Cannot be built using Wild Location cards — ONLY Brewery Industry card or Wild Industry card.

#### Merchant Locations (5) — All have printed `2` Link VP icons & Coal Market trade icons (`⇄`)
| ID | EN Name | KR Name | Merchant Tile Slots | Active Player Counts | Merchant Beer Bonus | Connected Cities |
|---|---|---|---|---|---|---|
| `shrewsbury` | Shrewsbury | 슈루즈베리 | 1 | 2, 3, 4 | `+4 VP` | `coalbrookdale` |
| `gloucester` | Gloucester | 글로스터 | 2 | 2, 3, 4 | Free Develop 1 tile (player chooses industry; no iron cost; cannot remove lightbulb Pottery) | `redditch`, `worcester` |
| `oxford` | Oxford | 옥스퍼드 | 2 | 2, 3, 4 | `+2 Income spaces` | `birmingham`, `redditch` |
| `warrington` | Warrington | 워링턴 | 2 | 3, 4 (no tiles in 2P) | `+£5` | `stoke-on-trent` |
| `nottingham` | Nottingham | 노팅엄 | 2 | 4 (no tiles in 2P/3P) | `+3 VP` | `derby` |

- **Rule:** Even when a Merchant location has NO merchant tiles (Warrington in 2P; Nottingham in 2P/3P), its printed trade icon STILL connects to the Coal Market for buying/selling coal, AND its printed `2` link icons STILL score 2 VP for adjacent Links!

#### 39 Links (Canal / Rail Availability)
- **Both Canal & Rail (30 links):**
  `belper-derby`, `birmingham-coventry`, `birmingham-dudley`, `birmingham-oxford`, `birmingham-tamworth`, `birmingham-walsall`, `birmingham-worcester`, `burton-on-trent-derby`, `burton-on-trent-stone`, `burton-on-trent-tamworth`, `cannock-stafford`, `cannock-farm-north`, `cannock-walsall`, `cannock-wolverhampton`, `coalbrookdale-kidderminster`, `coalbrookdale-shrewsbury`, `coalbrookdale-wolverhampton`, `derby-nottingham`, `dudley-kidderminster`, `dudley-wolverhampton`, `gloucester-redditch`, `gloucester-worcester`, `kidderminster-worcester` (**3-way: also connects `farm-south`**), `leek-stoke-on-trent`, `nuneaton-tamworth`, `oxford-redditch`, `stafford-stone`, `stoke-on-trent-stone`, `stoke-on-trent-warrington`, `walsall-wolverhampton`.
- **Canal-only (1 link):** `burton-on-trent-walsall`.
- **Rail-only (8 links):** `belper-leek`, `birmingham-nuneaton`, `birmingham-redditch`, `burton-on-trent-cannock`, `coventry-nuneaton`, `derby-uttoxeter`, `stone-uttoxeter`, `tamworth-walsall`.

### 3.2 Merchant Tiles (9 total)
- **2P pool (5 tiles):** `any` ×1, `cotton` ×1, `manufacturer` ×1, `blank` ×2
- **3P pool (7 tiles = 2P + 2):** adds `pottery` ×1, `blank` ×1
- **4P pool (9 tiles = 3P + 2):** adds `cotton` ×1, `manufacturer` ×1
- **Setup & Canal→Rail Reset:** 1 beer barrel placed beside every **non-blank** merchant tile. Blank tiles receive NO beer barrel and accept NO goods.

### 3.3 Card Deck (64 main + 8 Wild)
- **4P (64 cards):**
  - Location cards (41): `birmingham`×3, `coventry`×3, `coalbrookdale`×3, `derby`×3 (4P), `stoke-on-trent`×3 (3P+), `belper`×2 (4P), `leek`×2 (3P+), `stone`×2 (3P+), `uttoxeter`×2 (1 is 3P+, 1 is 4P), `stafford`×2, `burton-on-trent`×2, `cannock`×2, `dudley`×2, `kidderminster`×2, `wolverhampton`×2, `worcester`×2, `tamworth`×1, `walsall`×1, `nuneaton`×1, `redditch`×1.
  - Single-industry cards (15): `iron`×4 (2P+), `coal`×3 (2 are 2P+, 1 is 4P), `pottery`×3 (2 are 2P+, 1 is 4P), `brewery`×5 (2P+).
  - Dual-industry `[cotton, manufacturer]` cards (8): 6 are 3P+, 2 are 4P.
- **3P (54 cards):** removes 10 cards with `minPlayers === 4` (`derby`×3, `belper`×2, `uttoxeter`×1, `coal`×1, `pottery`×1, `cotton/manufacturer`×2).
- **2P (40 cards):** further removes 14 cards with `minPlayers === 3` (`stoke-on-trent`×3, `leek`×2, `stone`×2, `uttoxeter`×1, `cotton/manufacturer`×6).
- **Wild Decks (separate face-up stacks):** 4 `wild-location` + 4 `wild-industry`. Never enter Discard Pile — when spent/discarded, immediately return to their Wild stack.

### 3.4 Player Mat — 45 Industry Tiles per Player (Published Retail Stats)

| Industry | Lv | Qty | £ | Coal | Iron | Beer to Sell | Res Placed | VP | Income+ | Link VP | Special |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `cotton` | 1 | 3 | 12 | 0 | 0 | 1 | 0 | 5 | 5 | 1 | Canal-only |
| `cotton` | 2 | 2 | 14 | 1 | 0 | 1 | 0 | 5 | 4 | 2 | — |
| `cotton` | 3 | 3 | 16 | 1 | 1 | 1 | 0 | 9 | 3 | 1 | — |
| `cotton` | 4 | 3 | 18 | 1 | 1 | 1 | 0 | 12 | 2 | 1 | — |
| `manufacturer` | 1 | 1 | 8 | 1 | 0 | 1 | 0 | 3 | 5 | 2 | Canal-only |
| `manufacturer` | 2 | 2 | 10 | 0 | 1 | 1 | 0 | 5 | 1 | 1 | — |
| `manufacturer` | 3 | 1 | 12 | 2 | 0 | **0** | 0 | 4 | 4 | **0** | 0 beer to sell |
| `manufacturer` | 4 | 1 | 8 | 0 | 1 | 1 | 0 | 3 | 6 | 1 | — |
| `manufacturer` | 5 | 2 | 16 | 1 | 0 | 2 | 0 | 8 | 2 | 2 | — |
| `manufacturer` | 6 | 1 | 20 | 0 | 0 | 1 | 0 | 7 | 6 | 1 | — |
| `manufacturer` | 7 | 1 | 16 | 1 | 1 | **0** | 0 | 9 | 4 | **0** | 0 beer to sell |
| `manufacturer` | 8 | 2 | 20 | 0 | 2 | 1 | 0 | 11 | 1 | 1 | — |
| `pottery` | 1 | 1 | 17 | 0 | 1 | 1 | 0 | 10 | 5 | 1 | **Lightbulb (no Develop)**; buildable in BOTH eras! |
| `pottery` | 2 | 1 | **0** | 1 | 0 | 1 | 0 | 1 | 1 | 1 | — |
| `pottery` | 3 | 1 | 22 | 2 | 0 | 2 | 0 | 11 | 5 | 1 | **Lightbulb (no Develop)** |
| `pottery` | 4 | 1 | **0** | 1 | 0 | 1 | 0 | 1 | 1 | 1 | — |
| `pottery` | 5 | 1 | 24 | 2 | 0 | 2 | 0 | 20 | 5 | 1 | **Rail-only** |
| `coal` | 1 | 1 | 5 | 0 | 0 | — | 2 coal | 1 | 4 | 2 | Canal-only |
| `coal` | 2 | 2 | 7 | 0 | 0 | — | 3 coal | 2 | 7 | 1 | — |
| `coal` | 3 | 2 | 8 | 0 | 1 | — | 4 coal | 3 | 6 | 1 | — |
| `coal` | 4 | 2 | 10 | 0 | 1 | — | 5 coal | 4 | 5 | 1 | — |
| `iron` | 1 | 1 | 5 | 1 | 0 | — | 4 iron | 3 | 3 | 1 | Canal-only |
| `iron` | 2 | 1 | 7 | 1 | 0 | — | 4 iron | 5 | 3 | 1 | — |
| `iron` | 3 | 1 | 9 | 1 | 0 | — | 5 iron | 7 | 2 | 1 | — |
| `iron` | 4 | 1 | 12 | 1 | 0 | — | 6 iron | 9 | 1 | 1 | — |
| `brewery` | 1 | 2 | 5 | 0 | 1 | — | 1 (Canal) | 4 | 4 | 2 | Canal-only |
| `brewery` | 2 | 2 | 7 | 0 | 1 | — | 1 (Canal) / 2 (Rail) | 5 | 5 | 2 | — |
| `brewery` | 3 | 2 | 9 | 0 | 1 | — | 1 (Canal) / 2 (Rail) | 7 | 5 | 2 | — |
| `brewery` | 4 | 1 | 9 | 0 | 1 | — | 2 (Rail) | 10 | 5 | 2 | **Rail-only** |

- **Link tiles per player:** 14 maximum on board per era.
- **Starting resources:** £17 cash, VP marker at `0`, Income marker at space `10` (Income Level `0`), 8 cards in hand, 1 face-down card on personal Discard Pile.

### 3.5 Markets & Progress Track
- **Coal Market:** 14 fillable slots `[1,1,2,2,3,3,4,4,5,5,6,6,7,7]`, starts with 13 cubes (one £1 slot open). Fallback price when empty: `£8` (still requires connection to any Merchant location).
- **Iron Market:** 10 fillable slots `[1,1,2,2,3,3,4,4,5,5]`, starts with 8 cubes (both £1 slots open). Fallback price when empty: `£6` (no connection required).
- **Progress Track (0–99):**
  - Spaces `0..10` → Income Levels `-10..0` (1 space/level)
  - Spaces `11..30` → Income Levels `+1..+10` (2 spaces/level)
  - Spaces `31..60` → Income Levels `+11..+20` (3 spaces/level)
  - Spaces `61..96` → Income Levels `+21..+29` (4 spaces/level)
  - Spaces `97..99` → Income Level `+30` (3 spaces)
  - Income increases advance by **spaces** (capped at space 99). Loans drop by **3 income levels** (landing on the highest space of the target level; illegal if target level < -10).

### 3.6 Historical Characters (8 — 4 Player Colors)
Player colors: Red (`#c0392b`), Yellow (`#d49b24`), Purple (`#7b4298`), White/Ivory (`#dcd4c2`). Each color maps to two historical figures selectable at lobby/setup:
1. Sir Richard Arkwright / 리처드 아크라이트 경
2. Isambard Kingdom Brunel / 이점바드 킹덤 브루넬
3. Eliza Tinsley / 엘리자 틴슬리
4. George Stephenson / 조지 스티븐슨
5. James Watt / 제임스 와트
6. Sir Henry Bessemer / 헨리 베서머 경
7. Robert Owen / 로버트 오언
8. Eleanor Coade / 엘리노어 코에이드

---

## 4. Platform Core, Server, Auth, DB & Multiplayer Design

### 4.1 `packages/platform-core`
- `GameDefinition<TState, TAction, TConfig, TView>`:
  - `id`, `name`, `minPlayers`, `maxPlayers`, `variants`
  - `createInitialState(config, seed)`
  - `validateAction(state, playerId, action)` -> `{ ok: true } | { ok: false; code: string; message: string }`
  - `applyAction(state, playerId, action)` -> `{ state: TState; events: DomainEvent[] }`
  - `getLegalHints(state, playerId)` -> structured legal move/target helper for UI highlighting
  - `projectState(state, viewer: { kind: 'player'; playerId: string } | { kind: 'spectator' } | { kind: 'sandbox' })` -> `TView`
  - `isGameOver(state)` & `getResults(state)`
- **Event Sourcing & Replay (`ReplayEngine`)**:
  - Every match stores `{ gameId, version, seed, config, initialSnapshot?, actions: LoggedAction[] }`.
  - `reconstructAt(log, stepIndex)` deterministically replays from `seed` (or sandbox custom `initialSnapshot`) up to `stepIndex`.
  - `branchSandboxAt(log, stepIndex)` produces a standalone mutable Sandbox document at any historical turn.
- **Deterministic PRNG**: Seeded Mulberry32 / xoshiro128** so shuffles (deck, merchants, turn order) are 100% reproducible across replays & tests.

### 4.2 `apps/server` (Fastify + `ws` + Drizzle ORM)
- **Database Schema (Drizzle SQLite via `node:sqlite`, PG-compatible column types)**:
  - `users`: `id`, `email` (unique, nullable for OAuth-only), `username` (unique), `displayName`, `passwordHash` (scrypt), `avatarUrl`, `preferredLocale`, `createdAt`
  - `oauth_accounts`: `id`, `userId`, `provider` (`'google'`), `providerAccountId`, `createdAt`
  - `sessions`: `id`, `userId`, `tokenHash`, `expiresAt`, `createdAt`
  - `rooms`: `id`, `code` (6-char uppercase invite code), `gameId`, `mode` (`'ranked' | 'casual'`), `variant` (`'standard' | 'introductory'`), `status` (`'lobby' | 'playing' | 'paused' | 'finished'`), `hostUserId`, `configJson`, `createdAt`, `updatedAt`
  - `room_seats`: `roomId`, `seatIndex`, `userId`, `displayName`, `color`, `characterId`, `ready`, `connected`
  - `matches`: `id`, `roomId`, `gameId`, `mode`, `variant`, `seed`, `configJson`, `initialSnapshotJson`, `status`, `winnerUserIdsJson`, `finalScoresJson`, `startedAt`, `finishedAt`
  - `match_actions`: `id`, `matchId`, `seq`, `playerId`, `actionJson`, `createdAt`
  - `player_stats`: `userId`, `gameId`, `rankedPlayed`, `rankedWins`, `casualPlayed`, `casualWins`, `eloRating` (starts 1200, multiplayer Elo update on Ranked finish), `bestScore`, `avgScore`, `updatedAt`
- **Auth Endpoints**:
  - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
  - `GET /api/auth/google` (redirects to Google OAuth 2.0 consent URL with CSRF state cookie; returns clear status if `GOOGLE_CLIENT_ID` unset)
  - `GET /api/auth/google/callback` (exchanges code -> fetches Google userinfo -> creates/links user -> sets HTTP-only cookie -> redirects to web app)
  - `GET /api/auth/providers` (tells frontend whether Google OAuth is configured in this deployment so UI shows/enables it cleanly)
- **Rooms, Matches, Stats & Replay Endpoints**:
  - `GET /api/games`, `GET /api/rooms`, `POST /api/rooms`, `POST /api/rooms/join/:code`, `GET /api/rooms/:id`
  - `GET /api/matches` (history with filters), `GET /api/matches/:id/replay` (full event-sourced replay JSON for finished matches, or redacted live log), `GET /api/leaderboard` / `GET /api/users/:id/stats`
- **WebSocket Protocol (`/ws/rooms/:roomId`)**:
  - Authenticated via session cookie (or ephemeral guest token for casual/spectator).
  - Events: `room:state`, `seat:update`, `game:start`, `game:action`, `game:state` (individually projected per socket via `projectState`), `undo:request`, `undo:vote`, `game:pause`, `game:resume`, `chat:message`, `spectator:join`, `error`.
  - **Ranked vs Casual Enforcement**:
    - `ranked`: Requires logged-in accounts for all seats; Undo endpoints/messages rejected; hands & face-down discard strictly redacted; spectators see public board & card counts only (hands redacted); records Elo & official stats on completion.
    - `casual`: Supports host/unanimous Undo vote (replays action log to `seq - 1`), pause/resume on disconnect, sandbox JSON export at any time, and guest participants.

---

## 5. Web Client & Brass: Birmingham Visual/UX Design (`apps/web`)

### Visual Direction (Victorian Industrial Craft — Day & Night Sides)
- **Typography**: Clean 2-font pairing — `"Cinzel"` / `"Noto Serif KR"` for Victorian display headings & city banners + `"Inter"` / `"Noto Sans KR"` with `tabular-nums` for crisp costs, income, VP, and UI copy.
- **Two Authentic Board Themes (Toggleable live in-game)**:
  - **Night Side (밤 — Default)**: Deep coal-soot charcoal (`#12151a`), gaslight warm amber (`#e09f3e`), burnished brass (`#c59b52`), iron oxide (`#b85d38`), canal slate blue (`#3b6e8c`).
  - **Day Side (낮)**: Warm industrial parchment (`#ebe3d3`), iron-ink charcoal (`#1f2429`), brass bronze (`#8d6628`), brick terracotta (`#a94432`), steel canal blue (`#2f6282`).
- **Workspace-First Layout** (no bloated marketing hero — opens straight into the sleek Platform Hub with Game Cards, Live Rooms, Quick Local Hotseat, Sandbox Launch, Leaderboard/History, and Auth controls; clicking into a game enters a full-viewport Tabletop Stage):
  - **Center Canvas (~70% width)**: Interactive pan/zoom SVG West Midlands Map (`viewBox 0 0 1200 1000`) with stylized river/canal paths, rail sleepers, 20 region-colored city banners with clickable single/dual industry slots, 2 Farm Breweries, 5 Merchant stations with live merchant tiles & beer barrels + bonus icons, interactive Coal Market (14 slots + £8 fallback) & Iron Market (10 slots + £6 fallback), perimeter Progress Track (0–99 with live VP hexagons & Income discs), and Turn Order barrel column (showing character portraits & current-round £ spent).
  - **Right Inspector Drawer**: Tabbed compact panel — **Action & Hybrid Wizard** (live cost/income delta, ambiguity resource picker popover, multi-sell chain builder, Gloucester free-develop picker), **Player Mat** (interactive 45-tile matrix for self or any opponent), **Action Log & Replay Scrubber** (timeline slider + "Branch to Sandbox"), and **Sandbox State Editor** (when in Sandbox mode: jump to Rail Era, edit money/income/VP/markets/tiles/links/hands, JSON export/import).
  - **Bottom Hand Bar**: Interactive fanned/grid card hand (with bilingual location/industry labels, Wild stacks with remaining counts, quick card-click to highlight valid build cities on the board, plus Pass / Loan / Scout / Develop / Network / Sell controls).
  - **Hotseat Privacy Curtain**: Optional full-overlay between human turns ("다음 차례: [플레이어] — 클릭하여 손패 확인"), toggleable for solo practice.
  - **In-game Rulebook Tips**: Contextual subtle tooltips on special components (e.g., Pottery Lightbulb icon, 3-way Kidderminster–Worcester–Farm link, Rail Era 1st-level restriction, Coal vs Iron connectivity rule).

---

## 6. Multi-Agent Orchestration & Verification Strategy

We dynamically allocate tasks across **Codex**, **Claude**, and **Antigravity** via Orca (`orca orchestration`) with isolated Git worktrees per parallel lane, merging sequentially into `main`, running cross-agent code reviews, and pushing verified milestones to `origin/main`:
1. **Milestone 1 (Foundation & Scaffold — Antigravity)**: Initialize monorepo, workspace configs, TypeScript base, shared tooling, commit & push initial scaffold, register repo with Orca.
2. **Milestone 2 (Parallel Core Build — Codex + Claude)**:
   - **Worker A (`codex`)**: `packages/platform-core` + `packages/game-brass-birmingham` (complete canonical data, 100% rules engine, legal-move queries, redaction, exhaustive Vitest suite covering every single rulebook highlight & edge case).
   - **Worker B (`claude`)**: `apps/server` (Fastify, Google OAuth 2.0, scrypt local auth, Drizzle ORM `node:sqlite` + PG schema, Ranked/Casual WS room runtime, spectator projection, match history/Elo/replays, server integration tests). *(Receives exact `platform-core` contract upfront and wires against real engine on integration.)*
3. **Milestone 3 (Cross-Review & Integration #1 — Antigravity + Claude/Codex)**:
   - Cross-review engine edge cases (`claude` reviews `codex`'s rules engine against every rulebook highlight!) and server security/redaction (`codex` reviews `claude`'s server!). Merge into `main`, run full workspace typecheck + tests, push to `origin/main`.
4. **Milestone 4 (Frontend Tabletop, SVG Board, Sandbox, Replay & Lobby — Claude + Codex)**:
   - **Worker C (`claude`)**: `apps/web` core app shell, i18n (KR/EN), Auth/Lobby/Rooms/Leaderboard/History views, Custom Interactive Day/Night SVG West Midlands Board (pan/zoom, all 20 cities + 2 farms + 5 merchants + 39 links + Coal/Iron Markets + Progress Track + Turn Order Track), Player Mat, and Hybrid Action UX + Resource Picker Popover.
   - **Worker D (`codex`)**: `apps/web` Hotseat Privacy Curtain, Event-Sourced Replay Timeline Scrubber + Branch-to-Sandbox, Full Sandbox State Editor + JSON Import/Export, Online WebSocket Client Store (Ranked/Casual/Undo-vote/Spectator/Reconnect), and Playwright E2E + visual verification suite (`tests/e2e`).
5. **Milestone 5 (Final Integration, Docker Compose, Full Verification & Push — Antigravity)**:
   - Merge all branches into `main`, write `Dockerfile` + `docker-compose.yml` + `README.md`, run full build + all Vitest suites + live Playwright E2E & visual screenshot audit (inspecting actual rendered Day/Night & KR/EN screenshots!), fix any visual/functional defects, verify clean tree, and push final `origin/main`.
