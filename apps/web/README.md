# @boardgame/web

React client for the platform hub and the Brass: Birmingham table. All rules run through `@boardgame/game-brass-birmingham`, so build `platform-core` and the game package first in a fresh checkout. `npm.cmd run dev` serves port 5173 and proxies `/api` and `/ws` to port 4000. The server also serves `apps/web/dist` directly.

## Structure

- `src/store/gameStore.ts` runs every table mode. `useTable()` gives components one description of the table, whichever mode is active.
- `src/components/game/ActionFlow.tsx` turns card clicks and board clicks into one draft. `src/lib/draft.ts` settles its resource sources.
- `src/lib/view.ts` fills redacted online views with placeholders so `previewAction` works on them. Never advance a game from that state.
- `src/lib/log.ts` infers online log entries from consecutive public views, because the server does not send other players' actions.
- `src/components/board/geometry.ts` holds city positions and link curves.
- `src/components/board/CardPreview.tsx` lights the slots a hovered card can use. It reads `hoveredCardId` by itself, so hovering never redraws the map. `ActionFlow` leaves that field out of its draft for the same reason.
- While no action is chosen, `ActionFlow` marks legal places `quiet`: they answer a press and take focus, but nothing on the board glows. A chosen action or card lights them.
- `src/components/game/CardFace.tsx` lays an oil painting from `public/assets/cards/` under a prerendered frame (`frame-{location,industry,wild}.webp`). The frames replace SVG lighting filters, so nothing on a card is filtered while it moves.
- `src/components/ui/SteamModal.tsx` is the brass-framed dialog, in parchment or iron. The drawer and the income ledger share its `.steam-ledger` surface.
- The table shows only what the Steam client shows. Before adding a label or button to it, consider the game menu (`GameMenuModal.tsx`) or a tooltip.
- `src/components/board/Terrain.tsx` lays the painted countryside of the current theme under the routes, with a ring of cloud over it. Those pictures (`county-night`, `county-day` and `mist` in `public/assets`) come from `tools/paint_county.py`, which reads the town positions from `geometry.ts`. Run it again after moving a town.
- `src/lib/tabletopAudio.ts` picks the sound for each move. Call `playTabletopCue` rather than `playCue`.
- In `styles.css`, `.tabletop` recolors panels to walnut or oak; `.rail` and `.plaque` are the brass-edged surfaces on it.

Sandbox edits start a new replay document from the edited state. Undo steps back across them. Changing "player to act" swaps two places in the turn order, since the engine has no patch for it.

## E2E hooks

Routes: `#/`, `#/history`, `#/leaderboard`, `#/play`, `#/room/<id>`, `#/watch/<id>`, `#/replay/<matchId>`.

| Area | `data-testid` |
|---|---|
| Navigation | `nav-home`, `nav-hub`, `nav-history`, `nav-leaderboard`, `nav-lang-toggle`, `nav-theme-toggle`, `nav-music-toggle`, `nav-sound-toggle`, `nav-user`, `btn-auth-open`, `btn-logout`, `toast` |
| Sign-in | `auth-modal`, `auth-tab-{login,register,guest}`, `auth-{email,displayName,password}`, `auth-submit`, `auth-error`, `btn-google` (only where the server has Google sign-in) |
| Title screen | `page-hub`, `menu-local`, `menu-online`, `menu-sandbox`, `modal-local-setup`, `modal-online`, `modal-sandbox`, `nav-ambient-toggle`, `ambient-canvas` |
| Local setup (`modal-local-setup`, `modal-sandbox`) | `hotseat-count-{2,3,4}`, `hotseat-name-<i>`, `hotseat-seat-<i>-color-<color>`, `hotseat-seat-<i>-character`, `hotseat-curtain-toggle`, `hotseat-seed`, `btn-start-hotseat`, `sandbox-count-<n>`, `btn-start-sandbox`, `btn-import-json`, `input-import-json`, `btn-resume-local` (in the window of the saved game's own kind) |
| Rooms (`modal-online` and the room) | `live-rooms`, `room-total`, `rooms-error`, `room-mode-{casual,ranked}`, `room-count-<n>`, `btn-create-room`, `input-room-code`, `btn-join-code`, `room-row-<code>`, `btn-room-join`, `btn-room-spectate`, `room-code`, `btn-copy-code`, `my-seat-color-<color>`, `my-seat-character`, `btn-ready`, `btn-start-game`, `btn-leave-room`, `chat-input`, `chat-send` |
| Table | `page-play` (`data-mode`), `btn-game-menu`, `table-round`, `board-era` (`data-era`), `{deck,wild-location,wild-industry}-count`, `progress-toggle`, `btn-drawer-toggle`, `drawer` (`data-open`), `drawer-title`, `tab-{action,log,sandbox,chat}`, `undo-banner`, `undo-approve`, `undo-reject` |
| Game menu | `game-menu-modal`, `btn-menu-resume`, `table-mode` (online only), `btn-show-score`, `btn-request-undo`, `btn-pause`, `btn-resume`, `menu-music-toggle`, `nav-sound-toggle`, `menu-ambient-toggle`, `menu-volume`, `menu-volume-value`, `nav-theme-toggle`, `nav-lang-toggle`, `menu-camera-toggle`, `btn-toggle-curtain`, `btn-leave-table` |
| Game log | `action-log`, `btn-network-overlay` (`data-mode`), `btn-undo`, `btn-redo`, `btn-replay-turn`, `btn-open-in-sandbox`, `btn-export-table`. The sandbox has undo and redo in its editor |
| Effects | `ambient-canvas`, `table-fx-layer`, `cinematic-banner` (`data-variant`), `loan-ledger-overlay` (`data-from-level`, `data-to-level`) |
| Board | `svg-board` (`data-overview`), `network-overlay` (`data-mode`), `turn-focus-reticle`, `slot-<city>-<i>` (`data-tile`, `data-flipped`, `data-mark`), `link-<id>` (`data-owner`, `data-mark`), `merchant-<city>-<i>` (`data-type`, `data-beer`, `data-mark`), `merchant-bonus-<city>` (`data-bonus`), `btn-market-expand` (phones only), `coal-market` and `iron-market` (`data-count`), `right-industry-dock`, `btn-open-mat`, `dock-industry-<industry>` (`data-develop`), `progress-track` (`data-expanded`), `progress-close`, `income-token-<id>` (`data-space`), `turn-player-<id>`, `{money,vp,income,spent}-<id>`, `hover-preview` (`data-slots`), `steam-hover-card` |
| Reading or dragging a card | `reading-card` (a finger resting on a card, or a hand with no room to part), `drag-card-ghost`, `[data-drop-action="<action>"]` (`data-target`) |
| Hand and actions | `action-arc` (`data-mode`), `execution-arch` (`data-kind`), `action-wizard` (the build picker), `action-counter`, `action-step`, `hand-bar`, `card-<cardId>` (`data-card-type`), `hand-viewer`, `action-{build,network,develop,sell,loan,scout,pass}`, `action-confirm`, `action-reset`, `build-card-<industry>`, `build-blocked-<industry>`, `build-industry-<industry>`, `develop-<industry>` |
| Decisions | `hotseat-curtain`, `hotseat-curtain-reveal`, `hotseat-curtain-disable`, `gloucester-modal`, `gloucester-<industry>`, `gloucester-skip`, `shortfall-modal`, `demolish-<tileId>`, `score-modal`, `score-seat-<id>` (`data-rank`), `score-total-<id>`, `score-detail`, `score-winner`, `score-continue`, `score-replay`, `score-export`, `score-hub` |
| Player mat | `physical-mat-modal`, `mat-bg-image`, `fullmat-tab-<id>`, `fullmat-zone-<industry>`, `fullmat-<industry>-<level>` (`data-left`), `fullmat-develop`, `btn-close-mat-modal` |
| Replay | `replay-scrubber`, `replay-{first,prev,play,next,last,range,step}`, `btn-branch-sandbox`, `btn-export-json` |
| Sandbox editor | `sandbox-editor-panel`, `sandbox-act-as`, `sandbox-rail-jump`, `sandbox-{money,vp,income,coal,iron}`, `sandbox-add-card`, `sandbox-slot`, `sandbox-tile-{owner,industry,level}`, `sandbox-{place,flip,remove}-tile`, `sandbox-link-select`, `sandbox-{place,remove}-link`, `sandbox-merchant-<id>`, `sandbox-merchant-beer-<id>` |

Notes for tests:

- Choosing an action only starts a draft. Pick a card, then press `action-confirm`. Building needs no confirmation: `build-industry-<industry>` builds at once, unless a resource source still has to be picked on the board. Demolishing a tile and the Gloucester develop apply at once.
- `data-mark` is on the places that are lit. At rest nothing is lit, but every legal slot and link still takes a press. Links are thin and curved, so click them with `dispatchEvent('click')`.
- `#/`, `#/play` and `#/replay` have no site header. At the table, theme, language, sound and leaving are in the game menu (`btn-game-menu`, or Escape when no action is under way), and so are the votes of a casual room. Undo, redo, the network overlay, replaying a turn and export are in the log. A vote closes the menu; switches leave it open. Ctrl+Z, Ctrl+Shift+Z and N work without it.
- The side drawer starts closed in hotseat, online and spectator games, and open in the sandbox and replays. Use `btn-drawer-toggle` before choosing a tab. Hotseat games and replays have only the log there, with `drawer-title` in place of tabs. `tab-action` is its close button; closing it also ends sandbox editing.
- `execution-arch` replaces the seven medallions while an action is chosen, and says what to pick next. Rejected moves appear as a `toast`.
- Developing opens the physical mat once a card is chosen. Press a stack again for a second tile, and once more to put both back. `develop-<industry>` on the right rail does the same for one tile.
- After a turn the camera shows the move with `turn-focus-reticle`. Any press, key or wheel ends it.
- `btn-open-mat` (the right rail), M and a player's panel open `physical-mat-modal` without touching the drawer.
- A card has to move more than 8 px to become a drag. Only the topmost element under the pointer accepts it: a legal slot builds, and an action's medallion starts that action. While an action is under way its arch takes the card.
- Every name is shown in the chosen language only. Names on the map grow when the whole map is in view (`.board-far` in `styles.css`).
- While the map moves, `usePanZoom` slides the finished picture with a CSS transform. The `viewBox` is written, and the map redrawn, only when it stops.
- The drawn industry pictures are drawn once to a bitmap (`lib/bakedArt.ts`), because their SVG filters are too slow to run on every redraw.
- The curtain is on by default. Uncheck `hotseat-curtain-toggle` for faster runs.
- A fixed `hotseat-seed` gives the same deal every time.
- The hand, markets and player mat sections of the sandbox editor may be collapsed; click their `summary` first.
- `score-continue` appears after the Canal Era and has to be dismissed.
