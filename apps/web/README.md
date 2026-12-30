# @boardgame/web

React client for the platform hub and the Brass: Birmingham table. All rules run through `@boardgame/game-brass-birmingham`, so build `platform-core` and the game package first in a fresh checkout. `npm.cmd run dev` serves port 5173 and proxies `/api` and `/ws` to port 4000. The server also serves `apps/web/dist` directly.

## Structure

- `src/store/gameStore.ts` runs every table mode. `useTable()` gives components one description of the table, whichever mode is active.
- `src/components/game/ActionFlow.tsx` turns card clicks and board clicks into one draft. `src/lib/draft.ts` settles its resource sources.
- `src/lib/view.ts` fills redacted online views with placeholders so `previewAction` works on them. Never advance a game from that state.
- `src/lib/log.ts` infers online log entries from consecutive public views, because the server does not send other players' actions.
- `src/components/board/geometry.ts` holds city positions and link curves.
- `src/components/board/CardPreview.tsx` lights the slots a hovered card can use. It reads `hoveredCardId` by itself, so hovering never redraws the map. `ActionFlow` leaves that field out of its draft for the same reason.
- `src/components/board/Terrain.tsx` draws the painted maps at 110%, so their printed border falls outside the board and the brass frame takes its place.
- `src/lib/tabletopAudio.ts` picks the sound for each move. Call `playTabletopCue` rather than `playCue`.
- In `styles.css`, `.tabletop` recolors panels to walnut or oak; `.rail`, `.leather` and `.plaque` are the brass-edged surfaces on it.

Sandbox edits start a new replay document from the edited state. Undo steps back across them. Changing "player to act" swaps two places in the turn order, since the engine has no patch for it.

## E2E hooks

Routes: `#/`, `#/history`, `#/leaderboard`, `#/play`, `#/room/<id>`, `#/watch/<id>`, `#/replay/<matchId>`.

| Area | `data-testid` |
|---|---|
| Navigation | `nav-home`, `nav-hub`, `nav-history`, `nav-leaderboard`, `nav-lang-toggle`, `nav-theme-toggle`, `nav-music-toggle`, `nav-sound-toggle`, `nav-user`, `btn-auth-open`, `btn-logout`, `toast` |
| Sign-in | `auth-modal`, `auth-tab-{login,register,guest}`, `auth-{identifier,email,username,displayName,password}`, `auth-submit`, `auth-error`, `btn-google`, `google-note` |
| Title screen | `page-hub`, `menu-local`, `menu-online`, `menu-online-badge`, `menu-sandbox`, `modal-local-setup`, `modal-online`, `modal-sandbox`, `nav-ambient-toggle`, `ambient-canvas` |
| Local setup (`modal-local-setup`, `modal-sandbox`) | `hotseat-count-{2,3,4}`, `hotseat-variant-{standard,introductory}`, `hotseat-name-<i>`, `hotseat-seat-<i>-color-<color>`, `hotseat-seat-<i>-character`, `hotseat-curtain-toggle`, `hotseat-seed`, `btn-start-hotseat`, `sandbox-count-<n>`, `btn-start-sandbox`, `btn-import-json`, `input-import-json`, `btn-resume-local` |
| Rooms (`modal-online` and the room) | `live-rooms`, `rooms-error`, `room-mode-{casual,ranked}`, `room-variant-*`, `room-count-<n>`, `btn-create-room`, `input-room-code`, `btn-join-code`, `room-row-<code>`, `btn-room-join`, `btn-room-spectate`, `room-code`, `btn-copy-code`, `my-seat-color-<color>`, `my-seat-character`, `btn-ready`, `btn-start-game`, `btn-leave-room`, `chat-input`, `chat-send` |
| Table | `page-play` (`data-mode`), `table-round`, `table-turn`, `btn-network-overlay` (`data-mode`), `btn-replay-turn`, `btn-undo`, `btn-redo`, `btn-request-undo`, `undo-banner`, `undo-approve`, `undo-reject`, `btn-pause`, `btn-resume`, `btn-toggle-hints`, `btn-open-mat-modal`, `btn-legend`, `legend-popover`, `btn-game-menu`, `tab-{action,mat,log,sandbox,chat}`, `drawer` (`data-open`), `btn-drawer-toggle`, `turn-playback-bar`, `btn-skip-playback` |
| Game menu | `game-menu-modal`, `btn-menu-resume`, `menu-music-toggle`, `nav-sound-toggle`, `menu-ambient-toggle`, `menu-fx-toggle`, `menu-volume`, `menu-volume-value`, `nav-theme-toggle`, `nav-lang-toggle`, `menu-camera-toggle`, `btn-toggle-curtain`, `btn-open-in-sandbox`, `btn-export-table`, `btn-leave-table` |
| Effects | `ambient-canvas`, `table-fx-layer`, `cinematic-banner` (`data-variant`) |
| Board | `svg-board`, `board-era` (`data-era`), `network-overlay` (`data-mode`), `turn-focus-reticle`, `slot-<city>-<i>` (`data-tile`, `data-flipped`, `data-mark`), `link-<id>` (`data-owner`, `data-mark`), `merchant-<city>-<i>` (`data-type`, `data-beer`, `data-mark`), `btn-market-expand`, `market-prices`, `coal-market` and `iron-market` (`data-count`), `right-industry-dock`, `dock-industry-<industry>`, `board-zoom-{in,out,reset}` (`data-overview`), `progress-track`, `progress-toggle`, `turn-player-<id>`, `{money,vp,income,spent}-<id>`, `hover-preview` (`data-slots`) |
| Dragging a card | `drag-card-ghost`, `drag-drop-zones`, `[data-drop-action="<action>"]` (`data-target`, `aria-disabled`) |
| Hand and actions | `action-wizard` (`data-kind`, `data-view`), `action-arc` (`data-mode`), `execution-arch`, `action-counter`, `action-step`, `hand-bar`, `card-<cardId>` (`data-card-type`), `hand-viewer`, `{deck,discard,wild-location,wild-industry}-count`, `btn-open-mat`, `action-{build,network,develop,sell,loan,scout,pass}`, `action-confirm`, `action-reset`, `action-error`, `preview-{cost,cash,income,vp}`, `build-card-<industry>`, `build-blocked-<industry>`, `build-industry-<industry>`, `develop-<industry>`, `sell-<tileId>-<merchantId>`, `sale-chain`, `resource-picker`, `resource-option-<sourceId>` |
| Decisions | `hotseat-curtain`, `hotseat-curtain-reveal`, `hotseat-curtain-disable`, `gloucester-modal`, `gloucester-<industry>`, `gloucester-skip`, `shortfall-modal`, `demolish-<tileId>`, `score-modal`, `score-winner`, `score-continue`, `score-replay`, `score-export`, `score-hub` |
| Player mat | `player-mat-panel`, `mat-tab-<id>`, `mat-row-<industry>`, `mat-<industry>-<level>` (`data-left`), `mat-develop-<industry>`, `mat-view-{physical,table}` |
| Replay | `replay-scrubber`, `replay-{first,prev,play,next,last,range,step}`, `btn-branch-sandbox`, `btn-export-json` |
| Sandbox editor | `sandbox-editor-panel`, `sandbox-act-as`, `sandbox-rail-jump`, `sandbox-{money,vp,income,coal,iron}`, `sandbox-add-card`, `sandbox-slot`, `sandbox-tile-{owner,industry,level}`, `sandbox-{place,flip,remove}-tile`, `sandbox-link-select`, `sandbox-{place,remove}-link`, `sandbox-merchant-<id>`, `sandbox-merchant-beer-<id>` |

Notes for tests:

- Choosing an action only starts a draft. Pick a card, then press `action-confirm`. Demolishing a tile and the Gloucester develop apply at once.
- Only places with `data-mark` react to clicks. Links are thin and curved, so click them with `dispatchEvent('click')`.
- `#/`, `#/play` and `#/replay` have no site header. At the table, theme, language, sound, export and leaving are in the game menu (`btn-game-menu`, or Escape when no action is under way).
- The side drawer starts closed in hotseat, online and spectator games, and open in the sandbox and replays. Use `btn-drawer-toggle` before choosing a tab. `tab-action` is its close button; closing it also ends sandbox editing.
- `action-wizard` is the command bar above the hand, and exists only while an action or card is chosen. `preview-cost`, `preview-income` and `preview-vp` appear only when they change.
- `btn-open-mat`, `btn-open-mat-modal` and a player's barrel open `physical-mat-modal` without touching the drawer.
- A card has to move more than 8 px to become a drag. Only the topmost element under the pointer accepts it.
- Every name is shown in the chosen language only. Names on the map grow when the whole map is in view (`.board-far` in `styles.css`).
- While the map moves, `usePanZoom` slides the finished picture with a CSS transform. The `viewBox` is written, and the map redrawn, only when it stops.
- Card and industry paintings are drawn once to a bitmap (`lib/bakedArt.ts`), because their SVG filters are too slow to run on every redraw.
- The curtain is on by default. Uncheck `hotseat-curtain-toggle` for faster runs.
- A fixed `hotseat-seed` gives the same deal every time.
- The hand, markets and player mat sections of the sandbox editor may be collapsed; click their `summary` first.
- `score-continue` appears after the Canal Era and has to be dismissed.
