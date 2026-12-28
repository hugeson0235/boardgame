# 브라스: 버밍엄 스팀 디지털 보드게임 클라이언트 개편 구현 계획

> **오케스트레이션 실행 계획**: 본 계획은 3개의 독립 병렬 Orca 워커(Wave 1: 오디오·연출 엔진 / 풀스크린 타이틀·메뉴 셸 / 풀블리드 테이블 HUD·드래그)로 동시 구현한 뒤, `main` 통합 후 전담 E2E·시각 검수 워커(Wave 2)로 검증 및 폴리싱을 완료한다.

**목표:** 웹 크롬(상단 내비바·폼 로비·우측 고정 확정 폼)을 제거하고, 풀스크린 타이틀 화면·100% 풀블리드 테이블·플로팅 황동 HUD·플로팅 확정 바·직접 카드 드래그 앤 드롭·2.5D 상태차이 애니메이션/배너/환경 캔버스/빅토리아 환경음을 갖춘 스팀 공식 디지털 보드게임 수준의 `@boardgame/web` 클라이언트를 완성한다.

**아키텍처:** 기존 순수 규칙 엔진(`@boardgame/game-brass-birmingham`), 서버(`@boardgame/server`), 15종 WebP 아트 자산은 전혀 건드리지 않고, `apps/web` 내부를 3개의 파일 무충돌 도메인(① FX·배너·환경 캔버스·프로시저럴 환경음, ② 타이틀 화면·모달·인게임 ESC 메뉴·스토어·i18n, ③ 풀블리드 보드·플로팅 HUD·플로팅 확정 바·카드 드래그 앤 드롭)으로 분리해 병렬 구현한 뒤 `PlayPage`/`LobbyPage`/`App` 접점에서 통합한다.

**기술 스택:** React 19, TypeScript, Vite 7, Tailwind CSS 4, Zustand 5, SVG + HTML5 Canvas 2D + Web Audio API, Vitest, Playwright Chromium.

**설계 문서:** `docs/superpowers/specs/2026-12-28-steam-client-25d-overhaul-design.md`

## 전역 제약 사항

- `packages/platform-core`, `packages/game-brass-birmingham`, `apps/server`의 파일은 수정하지 않는다.
- Three.js / WebGL 3D 엔진이나 대용량 외부 오디오/비디오 파일은 추가하지 않는다.
- 모든 연출·파티클·배너는 `pointer-events: none` 비차단 오버레이로 동작하며, `prefers-reduced-motion: reduce`를 반드시 존중한다.
- 모든 신규 UI는 한국어(`ko`)를 기본으로 자연스럽게 작성하고 영어(`en`)도 병행 제공한다.
- Windows PowerShell 실행 환경에서는 `npm.cmd` / `npx.cmd`를 사용하고, `package.json` 스크립트는 크로스플랫폼 `npm`을 유지한다.
- 각 병렬 워커는 서로 다른 파일만 편집해 병합 충돌이 발생하지 않도록 한다.

## 중점 검토 실패 모드 (Review Focus)

1. **드래그 vs 클릭·패닝 충돌**: 손패 카드 드래그 시 보드 패닝(`usePanZoom`)이 동시에 발동하거나, 일반 클릭(`8px` 미만 이동)이 드래그로 오인되어 기존 클릭 플레이 및 Playwright 클릭 테스트가 깨지는 문제 → `useCardDrag` 8px 임계값 + `usePanZoom` 드래그 가드 + E2E 클릭/드래그 양쪽 검증.
2. **줌/패닝 상태에서 FX 좌표 어긋남**: 보드를 확대한 상태에서 타일·석탄·맥주·동전 비행 애니메이션이 엉뚱한 픽셀에 착지하는 문제 → `svg.getScreenCTM()` 실시간 좌표 변환 + 단위 테스트 및 E2E 확인.
3. **풀블리드 HUD가 외곽 도시·시장을 가림**: 상단 리본·좌측 오크통·하단 손패가 `1280×720`에서도 워링턴/워스터/글로스터/석탄시장을 영구히 가려 클릭 불가능해지는 문제 → 안전한 초기 뷰박스 패딩 + 자유 패닝/줌 + `1280×720` 및 `390×844` 스크린샷 실측 검수.
4. **샌드박스 편집 모드 전환 회귀**: 우측 서랍에서 `tab-action`이 빠졌을 때 샌드박스 모드에서 편집 상태와 실제 행동 플레이 상태 전환이 막히는 문제 → `editing = open && tab === 'sandbox'`로 단순화하고 서랍 닫기/다른 탭 전환/액션 시작 시 즉시 플레이 모드 복귀 + `sandbox-and-replay.spec.ts` 통과 검증.
5. **핫시트 가림막·모달과 ESC/배너 충돌**: 핫시트 가림막이 떠 있는 동안 차례 배너가 먼저 사라지거나 `Escape` 키가 실물 개인판/인증 모달 대신 인게임 메뉴를 동시에 여는 문제 → 모달 우선순위 체인(`AuthModal` / `PhysicalMatModal` / `TitleModals` / `HotseatCurtain` / 드래프트 취소 → 마지막에 `GameMenuModal`) 및 가림막 해제 후 배너 발화.

---

### Task 1 (Wave 1, Worktree `steam-audio-fx`): 2.5D 액션 FX 엔진, 시네마틱 배너, 환경 캔버스, 빅토리아 환경음

**파일 소유권:**
- 수정: `apps/web/src/lib/sound.ts`, `apps/web/src/lib/sound.test.ts`
- 생성: `apps/web/src/lib/ambientAudio.ts`, `apps/web/src/lib/ambientAudio.test.ts`, `apps/web/src/lib/fxTypes.ts`, `apps/web/src/lib/stateDiffFx.ts`, `apps/web/src/lib/stateDiffFx.test.ts`, `apps/web/src/components/fx/AmbientCanvas.tsx`, `apps/web/src/components/fx/TableEffectsLayer.tsx`, `apps/web/src/components/fx/CinematicBanner.tsx`, `apps/web/src/styles/fx.css`

**인터페이스:**
- 생성 Export:
  - `apps/web/src/lib/sound.ts`: `SoundCue`에 `'drag' | 'drop' | 'banner'` 추가, `masterVolume` 반영.
  - `apps/web/src/lib/ambientAudio.ts`: `syncAmbientAudio(enabled: boolean, volume?: number): void`, `stopAmbientAudio(): void`.
  - `apps/web/src/lib/stateDiffFx.ts`: `diffStateToFx(before: BrassState, after: BrassState, locale: Locale): FxEvent[]`.
  - `apps/web/src/components/fx/AmbientCanvas.tsx`: `AmbientCanvas({ mode, theme, state, svgRef, enabled }: AmbientCanvasProps)`.
  - `apps/web/src/components/fx/TableEffectsLayer.tsx`: `TableEffectsLayer({ state, positionKey, mode, svgRef, suppress }: TableEffectsLayerProps)`.
  - `apps/web/src/components/fx/CinematicBanner.tsx`: `CinematicBanner({ state, positionKey, curtained, mode }: CinematicBannerProps)`.

- [ ] `stateDiffFx`와 `ambientAudio`의 단위 테스트 작성 및 구현.
- [ ] `sound.ts` 마스터 볼륨 및 신규 큐 3종 추가 + 기존 20개 테스트 유지 및 신규 테스트 추가.
- [ ] `AmbientCanvas`, `TableEffectsLayer`, `CinematicBanner`, `fx.css` 구현 (`prefers-reduced-motion` 및 `document.hidden` 안전 처리).
- [ ] `npm.cmd run typecheck -w @boardgame/web` 및 `npm.cmd run test -w @boardgame/web` 통과 확인 후 커밋.

---

### Task 2 (Wave 1, Worktree `steam-title-shell`): 풀스크린 스팀 타이틀 화면, 전용 모달, 인게임 ESC 메뉴, 보조 화면 폴리싱

**파일 소유권:**
- 수정: `apps/web/src/store/uiStore.ts`, `apps/web/src/i18n/strings.ts`, `apps/web/src/App.tsx`, `apps/web/src/components/ui/TopNav.tsx`, `apps/web/src/pages/LobbyPage.tsx`, `apps/web/src/pages/RoomLobbyPage.tsx`, `apps/web/src/pages/HistoryPage.tsx`, `apps/web/src/pages/LeaderboardPage.tsx`
- 생성: `apps/web/src/components/ui/TitleModals.tsx`, `apps/web/src/components/game/GameMenuModal.tsx`, `apps/web/src/styles/title.css`

**인터페이스:**
- 생성 Export:
  - `apps/web/src/store/uiStore.ts`: `ambientEnabled`, `ambientFxEnabled`, `masterVolume`, `toggleAmbient()`, `toggleAmbientFx()`, `setMasterVolume(v: number)` (`persist` `version: 2`, `matView: 'table'` 마이그레이션 보존).
  - `apps/web/src/pages/LobbyPage.tsx`: `LobbyPage({ ambientSlot?: ReactNode })`.
  - `apps/web/src/components/game/GameMenuModal.tsx`: `GameMenuModal({ open: boolean; onClose(): void; table: Table })`.

- [ ] `uiStore.ts` v2 상태/마이그레이션 및 `strings.ts` 한국어·영어 키 추가.
- [ ] `App.tsx`와 `TopNav.tsx` 개편: 타이틀 화면·게임 테이블에서 웹 내비바 제거, 보조 화면에만 스팀 스타일 서브 헤더 유지.
- [ ] `LobbyPage.tsx` 풀스크린 스팀 타이틀 화면 + `TitleModals.tsx`(로컬 설정 / 온라인 멀티플레이 / 샌드박스·리플레이 모달) + `title.css` 구현.
- [ ] `GameMenuModal.tsx` 인게임 일시정지/설정 메뉴 구현 및 `RoomLobbyPage`, `HistoryPage`, `LeaderboardPage` 황동 테마 통일.
- [ ] `npm.cmd run typecheck -w @boardgame/web` 및 `npm.cmd run build -w @boardgame/web` 통과 확인 후 커밋.

---

### Task 3 (Wave 1, Worktree `steam-tabletop-hud-drag`): 100% 풀블리드 테이블, 플로팅 HUD, 플로팅 확정 바, 카드 드래그 앤 드롭

**파일 소유권:**
- 수정: `apps/web/src/store/draftStore.ts`, `apps/web/src/components/board/BoardSvg.tsx`, `apps/web/src/components/board/CardPreview.tsx`, `apps/web/src/components/board/usePanZoom.ts`, `apps/web/src/components/board/TurnOrderTrack.tsx`, `apps/web/src/components/board/ProgressTrack.tsx`, `apps/web/src/components/game/ActionWizard.tsx`, `apps/web/src/components/game/HandBar.tsx`, `apps/web/src/components/game/ReplayScrubber.tsx`, `apps/web/src/pages/PlayPage.tsx`, `apps/web/src/styles.css`
- 생성: `apps/web/src/components/game/useCardDrag.ts`, `apps/web/src/components/game/DragCardOverlay.tsx`

**인터페이스:**
- 생성 Export:
  - `apps/web/src/store/draftStore.ts`: `draggingCardId`, `setDraggingCard`, `lastCardRect`, `setLastCardRect`.
  - `apps/web/src/components/board/BoardSvg.tsx`: `BoardSvg({ fullBleed?, svgRef?, extraOverlay?, ... })`.
  - `apps/web/src/components/board/TurnOrderTrack.tsx`: `TurnOrderTrack({ state, currentId, onInspectPlayer? })`.
  - `apps/web/src/pages/PlayPage.tsx`: 풀블리드 테이블, 플로팅 상단/좌측/하단 HUD, 플로팅 확정 바, 우측 오버레이 서랍, `btn-game-menu` 및 `Escape` 훅(통합 시 `GameMenuModal`, `AmbientCanvas`, `TableEffectsLayer`, `CinematicBanner` 연결).

- [ ] `draftStore.ts`, `useCardDrag.ts`, `DragCardOverlay.tsx`, `CardPreview.tsx`, `usePanZoom.ts` 드래그 앤 드롭 및 패닝 충돌 방지 구현.
- [ ] `BoardSvg.tsx` 풀블리드 지원 + 안전한 초기 프레이밍 + `TurnOrderTrack.tsx` 플로팅 오크통(클릭 시 실물 개인판) + `ProgressTrack.tsx` 플로팅 상단 리본.
- [ ] `ActionWizard.tsx` 플로팅 확정 바 + `HandBar.tsx` 프레임리스 하단 손패/더미/황동 행동 씰 + `ReplayScrubber.tsx` 플로팅 필름스트립.
- [ ] `PlayPage.tsx` 및 `styles.css` 전면 개편.
- [ ] `npm.cmd run typecheck -w @boardgame/web` 및 `npm.cmd run build -w @boardgame/web` 통과 확인 후 커밋.

---

### Task 4 (Coordinator 통합 + Wave 2, Worktree `steam-e2e-polish`): 통합 연결, E2E 갱신·신규 테스트, 스크린샷 실측 검수 및 시각 폴리싱

- [ ] Coordinator가 Wave 1 3개 브랜치를 `main`에 병합하고 `App.tsx`, `LobbyPage.tsx`, `PlayPage.tsx`, `tabletopAudio.ts` 접점을 연결한 뒤 `build`, `typecheck`, `test` 통과 확인.
- [ ] Wave 2 워커(`steam-e2e-polish`)가 기존 6개 E2E 스펙을 새 타이틀 모달·인게임 메뉴·플로팅 확정 바에 맞게 갱신하고, 신규 `tests/e2e/steam-client-ux.spec.ts`(풀스크린 타이틀, 웹 내비바 부재, 카드 드래그 앤 드롭, 오크통 클릭 실물판, ESC 메뉴, 1280×720 및 390×844 무오버플로 검증)를 추가.
- [ ] 전체 스크린샷(`01`~`11`) 촬영 및 시각 결함 수정.
- [ ] Coordinator가 모든 스크린샷을 직접 눈으로 확인하고 최종 `build`, `typecheck`, `test`, `test:e2e` 통과 확인 후 `origin/main` 푸시 및 GitHub Actions CI 통과 확인.
