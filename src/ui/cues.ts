// Which sound a rules step or a board event makes. Pure: no audio here, so the mapping is tested without a browser.
// The rules emit no events for buying or paying rent, so those cues are read from the state before and after the action:
// a purchase is the buy action; a rent is one player's cash going down while exactly one other player's goes up.
import type { BoardEvent } from '../render/view.ts';
import type { GameState } from '../rules/state.ts';
import type { Action } from '../rules/turn.ts';

export type Cue = 'dice' | 'hop' | 'buy' | 'rent' | 'build' | 'tet';

/** A cue to play, `count` times in a row (one hop per space walked). */
export interface CuePlay {
  readonly cue: Cue;
  readonly count: number;
}

/** Actions that move money between players without being rent. */
const NOT_RENT: ReadonlySet<Action['type']> = new Set(['answerTrade', 'propose']);

export function cueOfEvent(event: BoardEvent): CuePlay | null {
  switch (event.kind) {
    case 'roll':
      return { cue: 'dice', count: 1 };
    case 'move':
      return event.path.length > 0 ? { cue: 'hop', count: event.path.length } : null;
    case 'build':
      return event.level > 0 ? { cue: 'build', count: 1 } : null;
    case 'round':
      return event.tet ? { cue: 'tet', count: 1 } : null;
    case 'out':
    case 'owner':
    case 'end':
      return null;
  }
}

/** The cues an action makes that the board events do not show: a purchase, and a rent paid to another player. A build is a build event. */
export function cuesOfAction(before: GameState, after: GameState, action: Action): CuePlay[] {
  const cues: CuePlay[] = [];
  if (action.type === 'buy') cues.push({ cue: 'buy', count: 1 });
  if (!NOT_RENT.has(action.type)) {
    const paid = before.players.map((player, id) => (after.players[id]?.cash ?? player.cash) - player.cash);
    const payers = paid.filter((change) => change < 0).length;
    const receivers = paid.filter((change) => change > 0).length;
    if (payers === 1 && receivers === 1) cues.push({ cue: 'rent', count: 1 });
  }
  return cues;
}
