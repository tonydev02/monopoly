# Phố Phường

An original, Vietnam-themed 3D property-trading board game for the browser.
Working title; the folder is called `monopoly` only by habit. Nothing is playable yet.

## Commands

Needs Node 24 or newer.

    npm install
    npm run dev        # local dev server
    npm run typecheck  # TypeScript, strict; src/rules is also checked without DOM or Node types
    npm test           # Vitest
    npm run build      # production build into dist/
    npm run sim        # balance report: 10,000 bot-vs-bot games on a fixed seed list (about 15 s; CI runs 1,000)
    npm run measure:board  # builds, serves dist/ and measures the board in headless Chromium (Playwright);
                           # writes screenshots and measurements.json to /tmp (design section 5.2)

CI runs typecheck, test and build on every push and pull request.

## Layout

- `src/rules`: the game rules. Plain TypeScript: no DOM, no Three.js, no packages,
  nothing from the three folders below. `npm run typecheck` and
  `src/rules/boundary.test.ts` enforce this.
- `src/rules/turn.ts`: `applyAction(data, state, action)` plays one turn step as a pure function over
  the game state. All randomness comes from the seeded source in the state, so one seed replays one game.
- `src/rules/game-data.ts`: every space, number and card of the design, as one typed file.
  `validate-game-data.ts` checks a loaded copy of it: board size, known kinds, group references,
  whole-number money, rent levels, deck sizes and duplicate names.
- `src/sim`: headless bot-vs-bot simulator used to balance the numbers. `bot.ts` is the baseline bot,
  `game.ts` plays one game and books its money, `report.ts` checks the seven measures of design section 4.
- `src/render`: the 3D scene. The only folder that imports Three.js. `layout.ts` places the 36 spaces on a 10 x 10 grid;
  `board-geometry.ts` builds the one board mesh from `GAME_DATA`; `labels.ts` paints the Vietnamese names onto one canvas.
- `src/ui`: menus and HUD in plain DOM and CSS.

Three.js is the only runtime dependency; there is no UI framework.
