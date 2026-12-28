// Game rules: plain TypeScript, driven by a seeded random source.
// Nothing here may touch the DOM, Three.js, Node, or the sim, render and ui folders.
// Enforced by tsconfig.rules.json (no DOM or Node types) and src/rules/boundary.test.ts (imports).
export { applyAction, playDice, type Action, type RoadChoice } from './turn.ts';
export { createGame, getPlayer, type GameState, type Outcome, type Player } from './state.ts';
export { rentDue } from './rent.ts';
export { isTetRound } from './calendar.ts';
export { randomInt, seedRandom, shuffle, type RandomState } from './random.ts';
