import tic from './games/tic-tac-toe.js';
import four from './games/four-in-a-row.js';
import reversi from './games/reversi.js';

const modules = new Map();
export const catalogue = () => [...modules.values()];
export const getGame = (id) => modules.get(id);
export const supportedGame = (id) => modules.has(id);
export const experimental = (id) => id >= 0xff00 && id < 0xffff;
export const defaultGame = tic;
export const TTT = tic.id;

// Earlier releases stored Tic-tac-toe without an ID and practice drops as numbers.
export const gameId = (g) => g.game ?? (g.localGame === 'four-in-a-row' ? four.id : tic.id);
export const gameFor = (g) => getGame(gameId(g));
const failedReplays = new WeakMap();
export const availableMatch = (g) => {
  const game = gameFor(g);
  return game && game.revision === g.revision && failedReplays.get(g) !== game;
};

// A guest can time out or behave differently on replay. Isolate only that
// match, keep its saved frames and allow a fresh install to retry.
export function restoreCustomMatches(matches, installed) {
  let failed = 0;
  for (const match of matches) {
    const game = gameFor(match);
    if (!game?.custom || (installed && installed !== game) || !availableMatch(match)) continue;
    try {
      position(match);
    } catch {
      failedReplays.set(match, game);
      failed++;
    }
  }
  return failed;
}
export function unregister(id) {
  if (!getGame(id)?.custom) throw Error('Built-in games can only be disabled.');
  modules.delete(id);
}
export const gameName = (g) => gameFor(g).name;
export const readMove = (game, frame) => frame.column ?? game.decodeMove(frame.body);

export function register(game) {
  if (!Number.isInteger(game.id) || game.id < 16 || game.id >= 65535) throw Error('Invalid game ID.');
  if (modules.has(game.id) || catalogue().some((other) => other.key === game.key))
    throw Error('Duplicate game ID or key.');
  for (const method of [
    'createState',
    'legalMoves',
    'applyMove',
    'encodeMove',
    'decodeMove',
    'describeMove',
    'piece',
    'cover',
    'render',
    'prompt',
    'summary',
  ]) {
    if (typeof game[method] !== 'function') throw Error('Missing game method ' + method);
  }
  if (!Number.isInteger(game.maxTurns) || game.maxTurns < 1 || game.maxTurns > 65535)
    throw Error('Invalid turn limit.');
  modules.set(game.id, Object.freeze(game));
}
for (const game of [tic, four, reversi]) register(game);

// Keep the derived board for each immutable turn so that opening Chat is linear.
// A confirmed rival joining move can replace the provisional first move.
const histories = new WeakMap();
export function position(g, through = g.frames.length - 1) {
  const game = gameFor(g);
  let history = histories.get(g);
  if (!history || history.game !== game || history.first !== g.frames[1]) {
    history = { game, first: g.frames[1], states: [game.createState()] };
    histories.set(g, history);
  }
  const n = Math.min(through, g.frames.length - 1);
  while (history.states.length <= n) {
    const frame = g.frames[history.states.length];
    history.states.push(game.applyMove(history.states.at(-1), readMove(game, frame)));
  }
  return history.states[n];
}
