import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { netWorth } from './ending.ts';
import { getPlayer, getProperty, type GameState } from './state.ts';
import { applyAction, playDice } from './turn.ts';
import { errorOf, expectOk, newGame, withPlayer, withProperty, withRound } from './fixtures.ts';

// Rule 1.12 (how the game ends) of monopoly/artifact:game-design.html.
// Space indices: Cần Thơ street 1 (price 80, stall 20); station 7 (price 200); fee 3 (Trạm Thu Phí, 50 tr).

/** The turn player is the last player of the round (round 60, the last seat), with their turn finished. */
function lastTurnOfTheCap(state: GameState): GameState {
  const last = state.seats[state.seats.length - 1] ?? 0;
  return withRound({ ...state, seatIndex: state.seats.length - 1, turn: { ...state.turn, player: last, stage: { kind: 'after' } } }, GAME_DATA.roundCap);
}

describe('1.12 how the game ends', () => {
  it('1.12.1 the game ends at once when only one player is left, and that player wins', () => {
    let state = newGame(2);
    const me = state.turn.player;
    const other = state.seats.find((id) => id !== me) ?? 1;
    state = withPlayer(state, me, { cash: 30, position: 0 });
    const ended = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(ended, me).out).toBe(true);
    expect(ended.result).toEqual({ winner: other, reason: 'last-standing' });
    expect(errorOf(applyAction(GAME_DATA, ended, { type: 'endTurn' }))).toMatch(/over/);
  });

  it('1.12.2 otherwise the game ends at the end of round 60, and the highest net worth wins', () => {
    let state = lastTurnOfTheCap(newGame(2));
    const second = state.seats.find((id) => id !== state.turn.player) ?? 1;
    state = withProperty(state, 7, { owner: second });
    const ended = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(ended.result).toEqual({ winner: second, reason: 'round-cap' });
    expect(errorOf(applyAction(GAME_DATA, ended, { type: 'endTurn' }))).toMatch(/over/);
  });

  it('1.12.2 the game does not end at the end of round 59', () => {
    const state = withRound(lastTurnOfTheCap(newGame(2)), GAME_DATA.roundCap - 1);
    const next = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(next.result).toBeNull();
    expect(next.round).toBe(GAME_DATA.roundCap);
  });

  it('1.12.3 net worth is cash, plus each unmortgaged property at its price, plus 40% of each mortgaged one, plus half the cost of each build level', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { cash: 1000 });
    state = withProperty(state, 1, { owner: me, buildLevel: 1 });
    state = withProperty(state, 7, { owner: me, mortgaged: true });
    // 1000 cash, 80 for the street at its price, 80 for the mortgaged station (40% of 200), 11 for the stall (half of 22).
    expect(netWorth(GAME_DATA, state, me)).toBe(1000 + 80 + 80 + 11);
    expect(getProperty(state, 7)?.mortgaged).toBe(true);
  });

  it('1.12.4 a tie on net worth goes to the player with more cash', () => {
    let state = lastTurnOfTheCap(newGame(2));
    const [me, them] = [state.turn.player, state.seats.find((id) => id !== state.turn.player) ?? 1];
    // Both are worth 1580: `me` holds a street at 80 and 1500 in cash, `them` holds 1580 in cash.
    state = withProperty(state, 1, { owner: me });
    state = withPlayer(state, me, { cash: 1500 });
    state = withPlayer(state, them, { cash: 1580 });
    expect(netWorth(GAME_DATA, state, me)).toBe(netWorth(GAME_DATA, state, them));
    const ended = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(ended.result).toEqual({ winner: them, reason: 'round-cap' });
  });

  it('1.12.4 with equal net worth and equal cash, the later seat wins', () => {
    const state = lastTurnOfTheCap(newGame(2));
    const later = state.seats[state.seats.length - 1];
    const ended = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(ended.result).toEqual({ winner: later, reason: 'round-cap' });
  });
});
