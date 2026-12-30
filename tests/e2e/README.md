# Chromium end-to-end tests

Run these commands from the repository root after installing dependencies and Playwright Chromium.

```powershell
npm.cmd run build
npx.cmd tsc -p tests/e2e
npm.cmd run test:e2e
```

Playwright starts the compiled server on `127.0.0.1:4173`. The same process serves the built web client, API and room sockets. Rebuild after changing any app or package. Each run starts with a fresh `test-results/e2e.db`, including fresh SQLite journal files, and disables Google OAuth. The online tests use separate browser contexts and check both the visible hands and incoming game state.

Run `npm.cmd run test:e2e -- visual-audit` to regenerate screenshots 01 to 08, 14 (1920x1080) and 15 (2560x1440) in `test-results/visual-audit/`, except `03g-card-drag-no-bar` and `03j-build-two-by-two-ko`. `deluxe-mat` writes 09, and `steam-client-ux` writes 03g, 03j and 10 to 13, so a full run refreshes them all. The audit checks the hub's catalog illustration and the table's interactive SVG separately. Playwright keeps failure traces and screenshots under `test-results/playwright/`.

## What the table must and must not show

- An idle board has no `data-mark` and no `.gaslight`, yet pressing a legal slot or link still starts its action. `expectSilentBoard` in `table.ts` checks the first half.
- Dragging a card shows no drop bar. The slots and the medallions themselves take the card.
- The income ledger lists levels +30 to -10 and all hundred spaces, with each player's portrait on their own space.
- The mat's backdrop, its six works and every kind of card must load real pictures. `expectPainted` checks `naturalWidth`.

## Web regressions covered

- A guest trying to join a Ranked room could get the previous Guest form or a 403 from an invite or spectator seat. Creating a Ranked room, joining from the list or by code, and taking a seat now open a fresh account-only prompt. A guest can still watch. For a code entered without an account, the client looks up the room mode in the public room list before prompting.
- English cash labels and amounts split across lines in the turn panel. The panel now gives each statistic its own line and leaves the currency sign to the coin beside it.
- At 1280×720 the hand clipped the seventh card and hid the eighth inside a horizontal scroller. Moving the counts beside the hand selector at compact laptop widths keeps all eight full-size cards in view.
- Confirming a develop from the action arch reopened the mat for the next player. It now opens only when a card is chosen.
