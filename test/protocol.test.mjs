import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  bytes,
  hex,
  decode,
  encode,
  verify,
  signingBytes,
  position,
  accept,
  action,
  crc,
} from '../src/protocol.js';
import { streamParser, streamEnvelope, parseInbox } from '../src/radio.js';
const fixture = async (name) => JSON.parse(await readFile(new URL(name, import.meta.url)));
const wire = await fixture('wire-vectors.json'),
  game = await fixture('game-vectors.json');
const keys = Object.values(wire.auth.public_keys);
const lookup = (p) => (p ? keys.find((k) => k.startsWith(p)) : null);
const [X, O] = keys,
  viewer = 'cafebabe'.padEnd(64, '0');
test('v0 codec round-trips all upstream valid wire and game vectors', async () => {
  for (const v of [...wire.valid, ...game.valid]) {
    const f = decode(bytes(v.frame_hex));
    assert.equal(hex(encode(f)), v.frame_hex, v.name);
    assert.equal(f.game, v.game_id);
    assert.equal(f.body, v.body_hex);
    if (f.signature) {
      assert.equal(hex(signingBytes(f)), v.signing_bytes_hex, v.name);
      assert.ok(await verify(f, lookup(f.sender)), v.name);
    }
  }
});
test('invalid wire vectors and invalid signatures are rejected', async () => {
  for (const v of wire.invalid) assert.throws(() => decode(bytes(v.frame_hex)), undefined, v.name);
  for (const v of wire.invalid_signatures) {
    let valid = false;
    try {
      valid = await verify(decode(bytes(v.frame_hex)), wire.auth.public_keys[v.expected_signer]);
    } catch {}
    assert.equal(valid, false, v.name);
  }
});
test('registered game replays full X win, O win and draw fixtures', () => {
  for (const m of game.matches) {
    const games = [];
    const g = accept(games, 'ch', action(77, X, O, 0), X, O, viewer).g;
    for (const [i, cell] of m.cells.entries()) {
      const x = i % 2 === 0;
      const a = accept(
        games,
        'ch',
        action(77, x ? X : O, x ? O : X, i + 1, cell),
        x ? X : O,
        x ? O : X,
        viewer,
      );
      assert.ok(a);
      assert.equal(a.ack, undefined);
    }
    const p = position(g);
    assert.equal(p.board.map((s) => s || '.').join(''), m.board);
    assert.equal(p.result.toLowerCase(), m.result.toLowerCase());
    assert.equal(accept(games, 'ch', action(77, O, X, m.cells.length + 1, 7), O, X, viewer), null);
  }
});
test('official spectator trace preserves first action and never acknowledges', async () => {
  const games = [];
  for (const v of game.spectator_trace) {
    const f = decode(bytes(v.frame_hex));
    const e = (await verify(f, lookup(f.sender)))
      ? accept(games, 'ch', f, lookup(f.sender), lookup(f.to), viewer)
      : null;
    assert.equal(e ? (e.conflict ? 'conflict' : 'processed') : 'ignored', v.status);
    assert.ok(!e?.ack);
    assert.equal(games[0]?.frames.length || 0, v.next_turn);
    assert.equal(
      games[0]
        ? position(games[0])
            .board.map((s) => s || '.')
            .join('')
        : '.........',
      v.board,
    );
  }
});
test('official open invitation and volunteer selection bind one match', async () => {
  const games = [];
  for (const [name, raw] of Object.entries(game.open_match)) {
    const f = decode(bytes(raw));
    assert.ok(await verify(f, lookup(f.sender)));
    assert.ok(accept(games, 'ch', f, lookup(f.sender), lookup(f.to), viewer), name);
  }
  assert.equal(games.length, 1);
  assert.equal(games[0].X, X);
  assert.equal(games[0].frames.length, 3);
});
test('a local provisional volunteer observes selection of a rival', () => {
  const games = [],
    rival = viewer;
  const g = accept(games, 'ch', action(1, O, null, 0), O, null, X).g;
  accept(games, 'ch', action(1, X, O, 1, 3), X, O, X, true);
  assert.ok(g.provisional);
  accept(games, 'ch', action(1, rival, O, 1, 6), rival, O, X);
  accept(games, 'ch', { ...action(1, O, rival, 1), ack: true, digest: crc('06') }, O, rival, X);
  assert.equal(g.X, rival);
  assert.equal(g.frames[1].body, '06');
  assert.equal(g.pending, null);
  assert.equal(g.provisional, false);
});
test('directed setup requires ACK; invalid replies cannot clear pending delivery', () => {
  const games = [],
    g = accept(games, 'ch', action(8, X, O, 0), X, O, X, true).g;
  assert.equal(accept(games, 'ch', action(8, X, O, 1, 4), X, O, X, true), null);
  const ack = { ...action(8, O, X, 0), ack: true };
  for (const f of [
    { ...ack, attempt: 3 },
    { ...ack, digest: 1 },
    { ...ack, id: 9 },
    { ...ack, turn: 1 },
  ]) {
    accept(games, 'ch', f, O, X, X);
    assert.ok(g.pending);
  }
  accept(games, 'ch', { ...ack, digest: 0 }, O, X, X);
  assert.equal(g.pending, null);
  const turn = action(8, X, O, 1, 4);
  accept(games, 'ch', turn, X, O, X, true);
  assert.equal(accept(games, 'ch', { ...action(8, O, X, 2, 0), digest: 7 }, O, X, X), null);
  assert.ok(g.pending);
  accept(games, 'ch', { ...action(8, O, X, 2, 0), digest: crc('04') }, O, X, X);
  assert.equal(g.pending, null);
  assert.equal(g.frames.length, 3);
  assert.equal(accept(games, 'other', action(8, O, X, 2, 1), O, X, X), null);
});
test('TCP/USB framing accepts partial headers, split payloads and coalesced frames', () => {
  const got = [],
    parse = streamParser((f) => got.push(hex(f)));
  parse(Uint8Array.of(0, 62));
  parse(Uint8Array.of(3, 0, 1));
  parse(Uint8Array.of(2, 3, 62, 1, 0, 10));
  assert.deepEqual(got, ['010203', '0a']);
  assert.equal(hex(streamEnvelope(bytes('010203'))), '3c0300010203');
});
test('companion inbox parses channel data, standard and v3 text with SNR header', () => {
  for (const [raw, kind, text] of [
    ['0802ff00010000006869', 'channel', 'hi'],
    ['110c000002ff00010000006869', 'channel', 'hi'],
    ['07010203040506ff00010000006869', 'dm', 'hi'],
    ['100c0000010203040506ff00010000006869', 'dm', 'hi'],
  ]) {
    const m = parseInbox(bytes(raw));
    assert.equal(m.text, text);
    assert.equal(m.kind, kind);
    assert.equal(m.at, 1000);
  }
  const m = parseInbox(bytes('1b14000002ff12ab03112233'));
  assert.equal(m.outer, 0xab12);
  assert.equal(hex(m.data), '112233');
  assert.equal(m.slot, 2);
  assert.equal(parseInbox(bytes('1b14000002ff12ab031122')), null);
});
