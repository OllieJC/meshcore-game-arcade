import test from 'node:test';
import assert from 'node:assert/strict';
import game, { PASS, evaluate, flips } from '../src/games/reversi.js';
import { accept, action, decode, encode, hex, position } from '../src/protocol.js';

const X = '11'.repeat(32),
  O = '22'.repeat(32),
  viewer = '33'.repeat(32);
const frame = (sender, recipient, n, move) => action(1, sender, recipient, n, move, game.id);
const wire = (f) => decode(encode(f));
const scope = 'radio';

test('Reversi starts with four legal black moves and flips only bracketed lines', () => {
  const start = game.createState();
  assert.deepEqual(start.moves, [19, 26, 37, 44]);
  assert.equal(game.describeMove(19), 'D3');
  const after = game.applyMove(start, 19);
  assert.equal(start.board[27], 'O');
  assert.deepEqual(after.turned, [27]);
  assert.equal(after.board[27], 'X');
  assert.deepEqual(after.scores, { X: 4, O: 1 });
  assert.deepEqual(after.moves, [18, 20, 34]);
  for (const n of [PASS, 0, 27, 64, -1, 1.5]) assert.throws(() => game.applyMove(start, n));
  assert.ok(game.render(start, { interactive: true, turn: 0 }).includes('data-cell="19"'));
  assert.ok(!game.render(after, { interactive: false, turn: 1 }).includes('data-cell'));
});

test('eight-direction captures never wrap past the edge of a row', () => {
  const b = Array(64).fill('');
  const offsets = [-9, -8, -7, -1, 1, 7, 8, 9];
  for (const d of offsets) {
    b[27 + d] = 'O';
    b[27 + 2 * d] = 'X';
  }
  assert.deepEqual(new Set(flips(b, 'X', 27)), new Set(offsets.map((d) => 27 + d)));
  const run = Array(64).fill('');
  run[8] = 'O';
  run[9] = 'X';
  assert.deepEqual(flips(run, 'X', 7), []);
  run[10] = 'O';
  run[11] = 'O';
  run[12] = 'O';
  assert.deepEqual(flips(run, 'X', 13), [12, 11, 10]);
});

test('no moves for either side ends early, full even scores draw, no pass after game over', () => {
  const early = evaluate(['', ...Array(63).fill('O')], 'X');
  assert.equal(early.result, 'O');
  assert.deepEqual(early.moves, []);
  assert.throws(() => game.applyMove(early, PASS));
  const draw = evaluate(
    Array.from({ length: 64 }, (_, i) => (i % 2 ? 'X' : 'O')),
    'X',
  );
  assert.equal(draw.result, 'Draw');
  assert.equal(game.botMove(draw), null);
});

test('invalid opening, pass or reply cannot claim an offer or replace a provisional join', () => {
  const games = [];
  const { g } = accept(games, scope, frame(O, null, 0), O, null, viewer);
  for (const body of ['', '00', 'ff', '40', '0101', '1b']) {
    assert.equal(accept(games, scope, { ...frame(X, O, 1), body }, X, O, viewer), null);
  }
  assert.deepEqual(g.candidates, {});
  assert.ok(accept(games, scope, frame(viewer, O, 1, 26), viewer, O, viewer, true));
  assert.equal(position(g).last, 26);
  assert.ok(accept(games, scope, frame(X, O, 1, 19), X, O, viewer));
  assert.equal(accept(games, scope, frame(O, X, 2, 0), O, X, viewer), null);
  assert.equal(g.X, viewer);
  assert.ok(accept(games, scope, frame(O, X, 2, 18), O, X, viewer));
  assert.equal(g.X, X);
  assert.equal(position(g, 1).last, 19);
  assert.equal(position(g).last, 18);
});

test('a full radio game with four passes, ACKs, retries and an observer replays identically', () => {
  const games = new Map([
    [X, []],
    [O, []],
    [viewer, []],
  ]);
  const moves = [
    19, 18, 17, 9, 1, 0, 26, 2, 10, 11, 3, 4, 8, 16, 37, 12, 5, 6, 255, 13, 255, 20, 255, 33, 25, 32, 24, 34,
    40, 29, 21, 22, 14, 15, 7, 23, 31, 30, 42, 38, 39, 41, 50, 43, 44, 45, 46, 47, 55, 48, 255, 49, 56, 51,
    52, 53, 54, 62, 57, 58, 59, 60, 61, 63,
  ];
  for (const [n, m] of [null, ...moves].entries()) {
    const [a, b] = !n || n % 2 ? [X, O] : [O, X];
    const packet = frame(a, b, n, m);
    if (n === 1) assert.equal(hex(encode(packet)), '0400111111112222222208ff0100010013');
    if (m === PASS) {
      assert.equal(packet.body, 'ff');
      assert.equal(game.botMove(position(games.get(a)[0])), PASS);
      assert.equal(accept(games.get(a), scope, frame(a, b, n, 10), a, b, a, true), null);
    }
    const sent = accept(games.get(a), scope, packet, a, b, a, true);
    const received = accept(games.get(b), scope, wire(packet), a, b, b);
    const observer = accept(games.get(viewer), scope, wire(packet), a, b, viewer);
    assert.equal(observer.ack, undefined);
    assert.equal(received.ack.game, game.id);
    const retry = accept(games.get(b), scope, wire({ ...packet, attempt: 1 }), a, b, b);
    assert.equal(retry.ack.attempt, 1);
    assert.equal(received.g.frames.length, n + 1);
    assert.ok(accept(games.get(a), scope, wire(received.ack), b, a, a));
    assert.equal(sent.g.pending, null);
    assert.deepEqual(position(sent.g), position(received.g));
    assert.deepEqual(position(sent.g), position(observer.g));
  }
  const g = JSON.parse(JSON.stringify(games.get(X)[0]));
  assert.equal(position(g).result, 'O');
  assert.deepEqual(position(g).scores, { X: 19, O: 45 });
  assert.deepEqual(position(g, 18).moves, [PASS]);
  assert.deepEqual(position(g, 18).board, position(g, 19).board);
  assert.equal(accept([g], scope, frame(X, O, 65, PASS), X, O, X, true), null);
});
