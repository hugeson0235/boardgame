# @boardgame/web

React client for the platform hub and the Brass: Birmingham table. All rules run through `@boardgame/game-brass-birmingham`, so build `platform-core` and the game package first in a fresh checkout. `npm.cmd run dev` serves port 5173 and proxies `/api` and `/ws` to port 4000. The server also serves `apps/web/dist` directly.

## Structure

- `src/store/gameStore.ts` runs every table mode. `useTable()` gives components one description of the table, whichever mode is active.
- `src/components/game/ActionFlow.tsx` turns card clicks and board clicks into one draft. `src/lib/draft.ts` settles its resource sources.
- `src/lib/view.ts` fills redacted online views with placeholders so `previewAction` works on them. Never advance a game from that state.
- `src/lib/log.ts` infers online log entries from consecutive public views, because the server does not send other players' actions.
- `src/components/board/geometry.ts` holds city positions and link curves.

Sandbox edits start a new replay document from the edited state. Undo steps back across them. Changing "player to act" swaps two places in the turn order, since the engine has no patch for it.

## E2E hooks

Routes: `#/`, `#/history`, `#/leaderboard`, `#/play`, `#/room/<id>`, `#/watch/<id>`, `#/replay/<matchId>`.

| Area | `data-testid` |
|---|---|
| Navigation | `nav-home`, `nav-hub`, `nav-history`, `nav-leaderboard`, `nav-lang-toggle`, `nav-theme-toggle`, `nav-sound-toggle`, `nav-user`, `btn-auth-open`, `btn-logout`, `toast` |
| Sign-in | `auth-modal`, `auth-tab-{login,register,guest}`, `auth-{identifier,email,username,displayName,password}`, `auth-submit`, `auth-error`, `btn-google`, `google-note` |
| Local setup | `hotseat-count-{2,3,4}`, `hotseat-variant-{standard,introductory}`, `hotseat-name-<i>`, `hotseat-seat-<i>-color-<color>`, `hotseat-seat-<i>-character`, `hotseat-curtain-toggle`, `hotseat-seed`, `btn-start-hotseat`, `sandbox-count-<n>`, `btn-start-sandbox`, `btn-import-json`, `input-import-json`, `btn-resume-local` |
| Rooms | `room-mode-{casual,ranked}`, `room-variant-*`, `room-count-<n>`, `btn-create-room`, `input-room-code`, `btn-join-code`, `room-row-<code>`, `btn-room-join`, `btn-room-spectate`, `room-code`, `btn-copy-code`, `my-seat-color-<color>`, `my-seat-character`, `btn-ready`, `btn-start-game`, `btn-leave-room`, `chat-input`, `chat-send` |
| Table | `page-play` (`data-mode`), `table-round`, `table-turn`, `btn-undo`, `btn-redo`, `btn-request-undo`, `undo-banner`, `undo-approve`, `undo-reject`, `btn-pause`, `btn-resume`, `btn-toggle-hints`, `btn-toggle-curtain`, `btn-open-in-sandbox`, `btn-export-table`, `btn-leave-table`, `tab-{action,mat,log,sandbox,chat}` |
| Board | `svg-board`, `board-era` (`data-era`), `slot-<city>-<i>` (`data-tile`, `data-flipped`, `data-mark`), `link-<id>` (`data-owner`, `data-mark`), `merchant-<city>-<i>` (`data-type`, `data-beer`, `data-mark`), `coal-market` and `iron-market` (`data-count`), `board-zoom-{in,out,reset}`, `progress-track`, `progress-toggle`, `turn-player-<id>`, `{money,vp,income,spent}-<id>` |
| Hand and actions | `hand-bar`, `card-<cardId>` (`data-card-type`), `hand-viewer`, `action-{build,network,develop,sell,loan,scout,pass}`, `action-confirm`, `action-reset`, `action-error`, `preview-{cost,cash,income,vp}`, `build-industry-<industry>`, `develop-<industry>`, `sell-<tileId>-<merchantId>`, `sale-chain`, `resource-picker`, `resource-option-<sourceId>` |
| Decisions | `hotseat-curtain`, `hotseat-curtain-reveal`, `hotseat-curtain-disable`, `gloucester-modal`, `gloucester-<industry>`, `gloucester-skip`, `shortfall-modal`, `demolish-<tileId>`, `score-modal`, `score-winner`, `score-continue`, `score-replay`, `score-export`, `score-hub` |
| Player mat | `player-mat-panel`, `mat-tab-<id>`, `mat-row-<industry>`, `mat-<industry>-<level>` (`data-left`), `mat-develop-<industry>` |
| Replay | `replay-scrubber`, `replay-{first,prev,play,next,last,range,step}`, `btn-branch-sandbox`, `btn-export-json` |
| Sandbox editor | `sandbox-editor-panel`, `sandbox-act-as`, `sandbox-rail-jump`, `sandbox-{money,vp,income,coal,iron}`, `sandbox-add-card`, `sandbox-slot`, `sandbox-tile-{owner,industry,level}`, `sandbox-{place,flip,remove}-tile`, `sandbox-link-select`, `sandbox-{place,remove}-link`, `sandbox-merchant-<id>`, `sandbox-merchant-beer-<id>` |

Notes for tests:

- Choosing an action only starts a draft. Pick a card, then press `action-confirm`. Demolishing a tile and the Gloucester develop apply at once.
- Only places with `data-mark` react to clicks. Links are thin and curved, so click them with `dispatchEvent('click')`.
- The curtain is on by default. Uncheck `hotseat-curtain-toggle` for faster runs.
- A fixed `hotseat-seed` gives the same deal every time.
- The hand, markets and player mat sections of the sandbox editor may be collapsed; click their `summary` first.
- `score-continue` appears after the Canal Era and has to be dismissed.
