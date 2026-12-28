// The Tết calendar (rule 1.5). Rounds 12, 24, 36, 48 and 60 are Tết rounds.
import type { GameData } from './game-data.ts';

export function isTetRound(data: GameData, round: number): boolean {
  return data.tetRounds.includes(round);
}
