import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  register,
  unregister,
  availableMatch,
  catalogue,
  getGame,
  gameFor,
  restoreCustomMatches,
} from '../src/game-registry.js';
import { importGame } from '../src/custom-game.js';
import { enabledGames, acceptsInvitation, gamePicker } from '../src/game-manager.js';
import { accept, action, position, encode, decode } from '../src/protocol.js';

const example = readFileSync(new URL('../src/games/take-away.js', import.meta.url), 'utf8');
const a = '11'.repeat(32),
  b = '22'.repeat(32),
  spectator = '33'.repeat(32);
test('each built-in module plays a legal complete game, renders and round trips its codec', () => {
  for (const game of catalogue()) {
    let state = game.createState();
    let turn = 0;
    while (!state.result) {
      const copy = structuredClone(state);
      const m = game.botMove(state);
      assert.ok(game.legalMoves(state).includes(m));
      assert.equal(game.decodeMove(game.encodeMove(m)), m);
      assert.match(game.render(state, { interactive: true, decor: true, turn }), /<button/);
      const next = game.applyMove(state, m);
      assert.deepEqual(state, copy);
      assert.notEqual(next.next, state.next);
      state = next;
      assert.ok(++turn <= game.maxTurns);
    }
    assert.equal(game.legalMoves(state).length, 0);
    assert.equal(game.botMove(state), null);
    assert.doesNotMatch(game.render(state, { interactive: false, decor: false, turn }), /<button/);
  }
});
test('duplicate modules fail, old matches keep their game, disabled games retain pending setups', () => {
  const game = getGame(0xff08);
  assert.throws(() => register(game), /Duplicate/);
  assert.throws(() => unregister(game.id), /Built-in/);
  assert.equal(gameFor({}).id, 0x10);
  assert.equal(gameFor({ localGame: 'four-in-a-row' }).id, 0xff04);
  const disabled = [game.id];
  const enabled = enabledGames(disabled);
  assert.doesNotMatch(gamePicker(enabled, enabled[0], true), /Reversi/);
  const games = [],
    setup = action(78, a, b, 0, null, game.id);
  assert.ok(!acceptsInvitation(games, 'here', setup, a, disabled));
  assert.ok(accept(games, 'here', setup, a, b, b));
  assert.ok(acceptsInvitation(games, 'here', { ...setup, attempt: 1 }, a, disabled));
  assert.ok(!acceptsInvitation(games, 'other', setup, a, disabled));
  assert.ok(acceptsInvitation(games, 'here', action(78, a, b, 1, 19, game.id), a, disabled));
});

test('single file game can play over MCGP and reinstall with intact history', async () => {
  const game = await importGame(example);
  register(game);
  try {
    const games = [];
    const play = (i, move) => {
      const [sender, to] = !i || i % 2 ? [a, b] : [b, a];
      const f = action(7, sender, to, i, move, game.id);
      return accept(games, 'scope', decode(encode(f)), sender, to, spectator);
    };
    const g = play(0).g;
    assert.equal(play(1, 4), null);
    for (let i = 1; i <= 5; i++) assert.ok(play(i, 3));
    assert.equal(position(g).result, 'X');
    assert.equal(position(g, 2).state.remaining, 9);
    assert.equal(play(6, 1), null);
    unregister(game.id);
    assert.ok(!availableMatch(g));
    register(await importGame(example + '\n// different revision'));
    assert.equal(availableMatch(g), false);
    unregister(game.id);
    register(await importGame(example));
    const restored = JSON.parse(JSON.stringify(g));
    const broken = structuredClone(restored);
    broken.frames[1].body = 'fe';
    assert.equal(restoreCustomMatches([broken, restored]), 1);
    assert.equal(availableMatch(broken), false);
    assert.equal(broken.frames[1].body, 'fe');
    assert.ok(availableMatch(restored));
    assert.deepEqual(position(restored), position(g));
  } finally {
    unregister(game.id);
  }
});
test('import limits IDs, handles exceptions, invalid moves and bounded execution', async () => {
  for (const source of [
    example.replace('0xff15', '0x0010'),
    example.replace('0xff15', '0xffff'),
    example.replace('return [1, 2, 3]', 'return [1, 1, 3]'),
    example.replace('move: n', 'move: 4'),
    example.replace("state.next === 'X' ? 'O' : 'X'", 'state.next'),
    'export default {}',
    '{}',
    'while(true){}',
    'x'.repeat(65537),
  ])
    await assert.rejects(importGame(source));
});
test('the guest cannot see browser or node globals, labels and titles are text', async () => {
  const module = await importGame(
    'if ([typeof fetch,typeof window,typeof document,typeof localStorage,typeof process,typeof require].some(t=>t!=="undefined")) throw Error();\n' +
      example.replace('Take Away', '<i>title</i>').replace("label: 'Take '", "label: '<b>'"),
  );
  const grid = module.render(module.createState(), { interactive: true });
  assert.ok(grid.includes('&lt;b&gt;'));
  assert.doesNotMatch(grid, /<b>/);
  assert.match(gamePicker([module], module, true), /&lt;i&gt;title/);
});
