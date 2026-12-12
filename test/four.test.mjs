import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import four, { COLS, ROWS, columnName } from '../src/games/four-in-a-row.js';
import { TTT, accept, action, bytes, crc, decode, encode, hex, position } from '../src/protocol.js';

const FOUR = four.id;
const botColumn = (g) => four.botMove(position(g));
const X = '11'.repeat(32),
  O = '22'.repeat(32),
  WATCH = '33'.repeat(32);
const frame = (from, to, turn, column) => action(1, from, to, turn, column, FOUR);
const wire = (f) => decode(encode(f));

function drop(g, column, player) {
  const [sender, to] = player === 'human' ? [X, O] : [O, X];
  return !!accept([g], g.scope, frame(sender, to, g.frames.length, column), sender, to, WATCH);
}

function match(columns) {
  const g = accept([], 'test', frame(X, O, 0), X, O, WATCH).g;
  columns.forEach((c, i) => assert.ok(drop(g, c, i % 2 ? 'bot' : 'human')));
  return g;
}
test('gravity, turn order and full columns survive saving and loading', () => {
  const g = match([0, 0, 0, 0, 0, 0]);
  assert.equal(drop(g, 0, 'human'), false);
  assert.equal(drop(g, 1, 'bot'), false);
  for (const c of [-1, 7, 0.5]) assert.equal(drop(g, c, 'human'), false);
  const p = position(JSON.parse(JSON.stringify(g)), 2);
  assert.equal(p.board[35], 'X');
  assert.equal(p.board[28], 'O');
  assert.equal(p.board[21], '');
  assert.ok(drop(g, 1, 'human'));
});
test('wins are detected in all four directions and stop play', () => {
  const diag = [0, 1, 1, 2, 6, 2, 2, 3, 6, 3, 5, 3, 3];
  for (const moves of [[0, 0, 1, 1, 2, 2, 3], [0, 1, 0, 1, 0, 1, 0], diag, diag.map((c) => 6 - c)]) {
    const g = match(moves),
      p = position(g);
    assert.equal(p.result, 'X');
    assert.equal(p.win.length, 4);
    assert.equal(position(g, moves.length - 1).result, null);
    assert.equal(drop(g, 4, 'bot'), false);
    assert.equal(botColumn(g), null);
  }
});
test('full game can draw on the forty-second drop', () => {
  const columns = [
    0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 4, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5,
    6, 6, 6, 6, 6, 6, 5,
  ];
  assert.equal(position(match(columns)).result, 'Draw');
});
test('Bitbot can win, block a loss and avoid a full column', () => {
  assert.equal(botColumn(match([6, 0, 6, 1, 5, 2, 5])), 3);
  assert.equal(botColumn(match([0, 4, 1, 4, 2])), 3);
  assert.notEqual(botColumn(match([3, 3, 3, 3, 3, 3, 1])), 3);
});

test('directed invitation requires setup ACK, retries keep the game and only drop once', () => {
  const left = [],
    right = [];
  const setup = frame(X, O, 0);
  assert.equal(hex(encode(setup)), '0400111111112222222204ff01000000');
  const { g } = accept(left, 'channel', setup, X, O, X, true);
  const { ack } = accept(right, 'channel', wire(setup), X, O, O);
  const move = frame(X, O, 1, 3);
  assert.equal(accept(left, 'channel', move, X, O, X, true), null);
  assert.equal(ack.game, FOUR);
  assert.equal(ack.digest, crc(''));
  accept(left, 'channel', wire(ack), O, X, X);
  assert.ok(accept(left, 'channel', move, X, O, X, true));
  const received = accept(right, 'channel', wire(move), X, O, O);
  received.g.answered[received.ackKey] = true;
  assert.equal(accept(right, 'channel', wire(move), X, O, O).ack, undefined);
  const retry = accept(right, 'channel', wire({ ...move, attempt: 1 }), X, O, O);
  assert.equal(retry.ack.attempt, 1);
  assert.equal(retry.ack.digest, crc('03'));
  assert.equal(retry.g.frames.length, 2);
  assert.equal(accept(left, 'channel', { ...retry.ack, digest: 42 }, O, X, X), null);
  assert.ok(g.pending);
  g.pending.attempt = 1;
  assert.ok(accept(left, 'channel', wire(retry.ack), O, X, X));
  assert.equal(g.pending, null);
  assert.deepEqual(position(g), position(retry.g));
});

test('open offer can select a rival and stack the second disc above the first', () => {
  const games = [];
  const { g } = accept(games, 'open', wire(frame(O, null, 0)), O, null, WATCH);
  assert.ok(accept(games, 'open', frame(WATCH, O, 1, 6), WATCH, O, WATCH, true));
  assert.equal(g.provisional, true);
  assert.ok(accept(games, 'open', wire(frame(X, O, 1, 1)), X, O, WATCH));
  assert.ok(accept(games, 'open', wire(frame(O, X, 2, 1)), O, X, WATCH));
  assert.equal(g.X, X);
  assert.equal(g.provisional, false);
  assert.equal(position(g).board[36], 'X');
  assert.equal(position(g).board[29], 'O');
  assert.equal(position(g).board[41], '');
});

test('game ID isolates the same match number and players, including invalid frames', () => {
  const games = [];
  const receive = (f) => accept(games, 'test', wire(f), X, O, WATCH);
  const tic = receive(action(1, X, O, 0)).g;
  const four = receive(frame(X, O, 0)).g;
  assert.equal(tic.game, TTT);
  for (const body of ['', '07', '08', 'ff', '0102']) assert.equal(receive({ ...frame(X, O, 1), body }), null);
  assert.equal(receive({ ...frame(X, O, 1, 0), game: 0xff05 }), null);
  assert.equal(receive(frame(X, O, 43, 0)), null);
  assert.ok(receive(frame(X, O, 1, 6)));
  assert.ok(receive(action(1, X, O, 1, 8)));
  assert.equal(position(tic).board[8], 'X');
  assert.equal(position(four).board[41], 'X');
  assert.equal(games.length, 2);
});

test('pre-alpha practice games keep their column history and can continue', () => {
  const g = {
    localGame: 'four-in-a-row',
    scope: 'test',
    id: 1,
    X,
    O,
    frames: [{ turn: 0 }, { turn: 1, column: 3 }],
  };
  assert.ok(accept([g], g.scope, frame(O, X, 2, 3), O, X, X));
  assert.equal(position(g).board[38], 'X');
  assert.equal(position(g).board[31], 'O');
});

test('two independent stations agree on all moves and ACKs in the Four in a Row wire fixture', () => {
  const fixture = JSON.parse(readFileSync(new URL('./four-vectors.json', import.meta.url), 'utf8'));
  const stations = new Map([
    [X, []],
    [O, []],
  ]);
  for (const [n, step] of fixture.steps.entries()) {
    const [sender, recipient] = n === 0 || n % 2 ? [X, O] : [O, X];
    const left = stations.get(sender),
      right = stations.get(recipient);
    const f = decode(bytes(step.frame));
    assert.equal(f.game, FOUR);
    if (n === 1) {
      for (const bad of fixture.invalidFirst)
        assert.equal(accept(right, 'radio', decode(bytes(bad)), sender, recipient, recipient), null);
      assert.equal(hex(encode({ ...f, attempt: 1 })), fixture.retryFirst);
    }
    const { g } = accept(left, 'radio', f, sender, recipient, sender, true);
    const received = accept(right, 'radio', f, sender, recipient, recipient);
    assert.equal(hex(encode(received.ack)), step.ack);
    assert.ok(accept(left, 'radio', decode(bytes(step.ack)), recipient, sender, sender));
    assert.equal(g.pending, null);
    const state = position(g);
    assert.deepEqual(state, position(received.g));
    assert.equal(state.result, n === 7 ? 'X' : null);
    if (n) assert.equal(columnName(state.last % COLS) + (ROWS - Math.floor(state.last / COLS)), step.landed);
  }
});
