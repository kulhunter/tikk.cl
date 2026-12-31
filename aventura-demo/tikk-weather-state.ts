import type { Game } from './core/Game';

const coastalWetness = new WeakMap<Game, { value: number }>();

/** Live, per-game uniform shared between the coastal weather and street material. */
export function tikkRoadWetness(game: Game): { value: number } {
  let state = coastalWetness.get(game);
  if (!state) {
    state = { value: 0 };
    coastalWetness.set(game, state);
  }
  return state;
}
