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
    npm run e2e            # plays a seeded game through the screen only (headless Chromium, Playwright): 2 people to the
                           # end screen, or --mode bots-rounds for 1 person and 3 bots; screenshots to /tmp/pho-e2e
                           # (needs `npx playwright install chromium` once)

Open `index.html` through `npm run dev` with query flags:

    ?demo              plays a seeded bot-vs-bot game on the board from start to end (bots are from src/sim)
    ?demo&seed=7       another game (default seed 1)
    ?demo&speed=4      faster (default 2); ?demo&skipTo=12 plays to round 12 without animation first
    ?measure           exposes the stage as window.phoPhuong for the measurement and screenshot scripts

CI runs typecheck, test and build on every push and pull request, the balance simulation, and the seeded two-person game (`npm run e2e`).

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
- `src/render`: the 3D scene. The only folder that imports Three.js. `layout.ts` places the 36 spaces on a 10 x 10 grid
  and the pieces, buildings and names on each tile; `board-geometry.ts` builds the one board mesh from `GAME_DATA`;
  `labels.ts` paints the Vietnamese names onto one canvas, turned up the side columns. `pieces.ts` (tokens with a ring in
  the player's colour, dice), `buildings.ts` (quán, tube houses, hotels, drawn instanced), `centre.ts` (coastline relief,
  decks, corner props, calendar) are built in code with vertex colours. `framing.ts` sets the default camera so the board
  fills the screen; `surface.ts` is the table under the board. Soft shadows are blobs in `table.ts`, not real-time shadows.
  `table.ts` holds the pieces and plays `BoardView` events on them; `motion.ts` runs the animations, which draw only while
  something moves and end at once under reduced motion.
- `src/demo`: the demo. `events.ts` derives the events (dice, moves, buildings, leavers, round, end) by comparing rules
  states before and after each action, since the rules module emits none; `demo.ts` plays a bot game through them.
  `events.test.ts` checks that the table follows the rules state after every event.
- `src/ui`: menus and HUD in plain DOM and CSS.

Three.js is the only runtime dependency; there is no UI framework.
