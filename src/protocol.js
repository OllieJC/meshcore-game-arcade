import { FOUR, COLS, ROWS, fourGame, fourPosition } from './four.js';

export const TTT = 0x0010;
export const gameId = (match) => (fourGame(match) ? FOUR : (match.game ?? TTT));
export const supportedGame = (id) => id === TTT || id === FOUR;
export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
// Local record IDs also need to work on an HTTP LAN preview.
export const localRecordId = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export function bytes(s) {
  if (!/^(?:[0-9a-f]{2})*$/i.test(s)) throw Error('Invalid hex bytes');
  return Uint8Array.from(s.match(/../g) || [], (n) => parseInt(n, 16));
}
export const le16 = (n) => [n & 255, (n >>> 8) & 255];
export const le32 = (n) => [...le16(n), ...le16(n >>> 16)];
export const u16 = (a, i) => a[i] | (a[i + 1] << 8);
export const u32 = (a, i) => (u16(a, i) + u16(a, i + 2) * 65536) >>> 0;

export function decode(a) {
  if (a.length < 12 || a.length > 165) throw Error('Invalid MCGP length');
  const flags = u16(a, 0),
    base = flags & 4 ? 10 : 6;
  const sigAt = a.length - (flags & 32 ? 64 : 0);
  const bodyEnd = sigAt - (flags & 16 ? 4 : 0);
  if (flags > 63 || bodyEnd < base + 6) throw Error('Invalid MCGP header');
  const game = u16(a, base),
    id = u16(a, base + 2),
    turn = u16(a, base + 4);
  const ack = Boolean(flags & 8);
  if (!id || game < 16 || game === 65535 || (!ack && turn === 0 && flags & 16)) throw Error('Reserved field');
  return {
    game,
    id,
    turn,
    ack,
    attempt: flags & 3,
    sender: hex(a.slice(2, 6)),
    to: base === 10 ? hex(a.slice(6, 10)) : null,
    body: hex(a.slice(base + 6, bodyEnd)),
    digest: flags & 16 ? u32(a, bodyEnd) : null,
    signature: hex(a.slice(sigAt)),
  };
}
function frameBody(f, signed) {
  const flags =
    (f.attempt || 0) | (f.to ? 4 : 0) | (f.ack ? 8 : 0) | (f.digest != null ? 16 : 0) | (signed ? 32 : 0);
  return Uint8Array.from([
    ...le16(flags),
    ...bytes(f.sender),
    ...bytes(f.to || ''),
    ...le16(f.game),
    ...le16(f.id),
    ...le16(f.turn),
    ...bytes(f.body),
    ...(f.digest != null ? le32(f.digest) : []),
  ]);
}
export function encode(f) {
  return Uint8Array.from([...frameBody(f, Boolean(f.signature)), ...bytes(f.signature || '')]);
}
export function signingBytes(f) {
  const payload = frameBody(f, true);
  if (payload.length + 64 > 165) throw Error('Signed frame exceeds the datagram limit.');
  return payload;
}
export async function verify(f, key) {
  if (!key || !key.startsWith(f.sender) || !f.signature) return false;
  try {
    const pub = await crypto.subtle.importKey('raw', bytes(key), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', pub, bytes(f.signature), encode(f).slice(0, -64));
  } catch {
    return false;
  }
}
export function crc(body) {
  let v = 0xffffffff;
  for (const b of bytes(body)) {
    v ^= b;
    for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  }
  return (v ^ 0xffffffff) >>> 0;
}

export const lines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
export const role = (turn) => (turn % 2 ? 'X' : 'O');
export function position(match, through = match.frames.length - 1) {
  if (fourGame(match)) return fourPosition(match, through);
  const board = Array(9).fill('');
  for (const f of match.frames.slice(1, through + 1)) board[parseInt(f.body, 16)] = role(f.turn);
  const win = lines.find((line) => board[line[0]] && line.every((i) => board[i] === board[line[0]]));
  return { board, win, result: win ? board[win[0]] : board.every(Boolean) ? 'Draw' : null };
}
export const prefix = (key) => key?.slice(0, 8);
export function freshId(games, scope, self, game = TTT) {
  const used = new Set(
    games
      .filter((g) => g.scope === scope && gameId(g) === game && [g.X, g.O].includes(self))
      .map((g) => g.id),
  );
  let id;
  do {
    id = crypto.getRandomValues(new Uint16Array(1))[0];
  } while (!id || used.has(id));
  return id;
}
export function action(id, sender, to, turn, cell, game = TTT) {
  return {
    game,
    id,
    sender: prefix(sender),
    to: prefix(to) || null,
    turn,
    body: cell == null ? '' : hex([cell]),
    ack: false,
    attempt: 0,
    digest: null,
    signature: '',
  };
}
const equivalent = (a, b) =>
  a.sender === b.sender &&
  a.to === b.to &&
  a.body === b.body &&
  a.digest === b.digest &&
  Boolean(a.signature) === Boolean(b.signature);

function record(g, f, self, local, at) {
  g.frames.push({ ...f, at });
  g.pending = local && f.to ? { turn: f.turn, attempt: f.attempt, at } : null;
  return response(g, f, self, local);
}
function response(g, f, self, local) {
  if (local || f.to !== prefix(self) || !(g.X === self || g.O === self)) return { g };
  const key = f.turn + '/' + f.attempt;
  g.answered ??= {};
  if (g.answered[key]) return { g };
  return {
    g,
    ack: {
      ...action(f.id, self, f.sender, f.turn, null, f.game),
      ack: true,
      attempt: f.attempt,
      digest: crc(f.body),
    },
    ackKey: key,
  };
}

// Callers verify signatures first and supply unique full keys from the contact book.
// Scope includes the channel-key fingerprint (or DM peer) and application data type.
export function accept(games, scope, f, sender, recipient, self, local = false, at = Date.now()) {
  if (
    !supportedGame(f.game) ||
    !sender ||
    prefix(sender) !== f.sender ||
    f.turn > (f.game === FOUR ? COLS * ROWS : 9) ||
    (f.to && prefix(recipient) !== f.to) ||
    (f.to && f.sender === f.to) ||
    (local && sender !== self) ||
    (f.ack && f.body !== '') ||
    (!f.ack && f.turn === 0 && (f.body !== '' || (!f.to && f.attempt))) ||
    (!f.ack &&
      f.turn > 0 &&
      (!f.to || !/^0[0-8]$/.test(f.body) || (f.game === FOUR && parseInt(f.body, 16) >= COLS)))
  )
    return null;
  const pool = games.filter((g) => g.scope === scope && gameId(g) === f.game && g.id === f.id);
  let g = pool.find((m) => [m.X, m.O].includes(sender));
  if (!f.ack && !f.turn && !g) {
    if (
      (!local && sender === self) ||
      games.length >= 256 ||
      (recipient && pool.some((m) => [m.X, m.O].includes(recipient)))
    )
      return null;
    g = {
      uid: localRecordId(),
      scope,
      id: f.id,
      game: f.game,
      X: f.to ? sender : null,
      O: f.to ? recipient : sender,
      open: !f.to,
      frames: [],
      pending: null,
      answered: {},
      candidates: {},
      provisional: false,
    };
    games.push(g);
    return record(g, f, self, local, at);
  }

  // An open invitation binds X only after a legal addressed join. Other observers
  // hold candidate first moves until the opener confirms its selection.
  if (!g && f.turn === 1 && !f.ack) {
    const offer = pool.find((m) => m.open && m.O === recipient && (m.frames.length === 1 || m.provisional));
    if (!offer || (sender === self && !local) || (f.digest != null && f.digest !== crc(''))) return null;
    if (self !== offer.O && !local) {
      if (Object.keys(offer.candidates).length >= 16 || offer.candidates[sender]) return null;
      offer.candidates[sender] = { ...f, at };
      return { g: offer };
    }
    g = offer;
    g.X = sender;
    g.provisional = local;
    return record(g, f, self, local, at);
  }
  if (!g) return null;
  if (
    g.open &&
    sender === g.O &&
    recipient &&
    ((f.ack && f.turn === 1) || (!f.ack && f.turn === 2)) &&
    (!g.X || g.provisional) &&
    g.X !== recipient
  ) {
    const candidate = g.candidates[recipient];
    // A rival join may arrive while our first move is still provisional.
    if (
      !candidate ||
      (f.digest != null && f.digest !== crc(candidate.body)) ||
      (f.game === TTT && !f.ack && f.body === candidate.body) ||
      pool.some((m) => m !== g && [m.X, m.O].includes(recipient))
    )
      return null;
    g.X = recipient;
    g.frames.splice(1, Infinity, candidate);
    g.provisional = false;
    g.pending = null;
  }
  const old = g.frames[f.turn];
  const actor = f.turn ? g[role(f.turn)] : g.open ? g.O : g.X;
  const other = actor === g.X ? g.O : g.X;
  if (f.ack) {
    if (
      !old ||
      !old.to ||
      sender !== other ||
      recipient !== actor ||
      (f.digest != null && f.digest !== crc(old.body))
    )
      return null;
    if (g.provisional && f.turn === 1 && recipient === g.X && f.attempt <= (g.pending?.attempt ?? 0))
      g.provisional = false;
    if (g.pending?.turn === f.turn && f.attempt <= g.pending.attempt && recipient === self) g.pending = null;
    return { g };
  }
  if (sender !== actor || (f.turn === 0 && g.open ? f.to !== null : recipient !== other)) return null;
  if (
    f.digest != null &&
    (!f.turn ||
      (!g.open && f.turn === 1) ||
      !g.frames[f.turn - 1] ||
      f.digest !== crc(g.frames[f.turn - 1].body))
  )
    return null;
  if (old) {
    if (!local && sender === self && !equivalent(old, f)) return null;
    if (!equivalent(old, f)) {
      g.conflict = f.turn;
      return { g, conflict: true };
    }
    return response(g, f, self, local);
  }
  if (
    (!local && actor === self) ||
    f.turn !== g.frames.length ||
    (local && g.pending) ||
    (!g.open && f.turn === 1 && g.pending?.turn === 0)
  )
    return null;
  const { board, result } = position(g);
  // Columns 0..6 double as the top-row indices, so an occupied index means a full column.
  if (result || board[parseInt(f.body, 16)]) return null;
  g.provisional = false;
  return record(g, f, self, local, at);
}
