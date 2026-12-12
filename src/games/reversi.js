import { byteCodec, opposite } from './kit.js';

export const PASS = 0xff;
const directions = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];
const squareName = (i) => 'ABCDEFGH'[i % 8] + (Math.floor(i / 8) + 1);
const color = (s) => (s === 'X' ? 'Black' : 'White');

export function flips(board, side, move) {
  if (!Number.isInteger(move) || move < 0 || move >= 64 || board[move]) return [];
  const found = [];
  for (const [dx, dy] of directions) {
    const ray = [];
    let x = (move % 8) + dx,
      y = Math.floor(move / 8) + dy;
    while (x >= 0 && x < 8 && y >= 0 && y < 8) {
      const i = y * 8 + x;
      if (!board[i]) break;
      if (board[i] === side) {
        found.push(...ray);
        break;
      }
      ray.push(i);
      x += dx;
      y += dy;
    }
  }
  return found;
}

function placements(board, side) {
  const options = [];
  for (let i = 0; i < 64; i++) if (!board[i] && flips(board, side, i).length) options.push(i);
  return options;
}

export function evaluate(board, next, last = null, turned = []) {
  const scores = { X: 0, O: 0 };
  for (const side of board) if (side) scores[side]++;
  const moves = placements(board, next);
  let result = null;
  if (!moves.length) {
    if (placements(board, opposite(next)).length) moves.push(PASS);
    else result = scores.X === scores.O ? 'Draw' : scores.X > scores.O ? 'X' : 'O';
  }
  return { board, next, last, turned, moves, scores, result };
}

function createState() {
  const board = Array(64).fill('');
  board[27] = board[36] = 'O';
  board[28] = board[35] = 'X';
  return evaluate(board, 'X');
}
function legalMoves(state) {
  return state.moves;
}
function applyMove(state, move) {
  if (!state.moves.includes(move)) throw Error('Illegal Reversi move');
  const board = state.board.slice();
  const turned = flips(board, state.next, move);
  if (move !== PASS) for (const cell of [move, ...turned]) board[cell] = state.next;
  return evaluate(board, opposite(state.next), move === PASS ? state.last : move, turned);
}

function botMove(state) {
  let best = null,
    high = -Infinity;
  for (const move of state.moves) {
    if (move === PASS) return PASS;
    const after = applyMove(state, move);
    const x = move % 8,
      y = Math.floor(move / 8);
    const edge = x === 0 || x === 7 || y === 0 || y === 7;
    const corner = [0, 7, 56, 63].includes(move);
    const risky = [0, 7, 56, 63].some(
      (c) => !state.board[c] && Math.abs(x - (c % 8)) <= 1 && Math.abs(y - Math.floor(c / 8)) <= 1,
    );
    const score = after.result
      ? after.result === state.next
        ? 10000
        : after.result === 'Draw'
          ? 0
          : -10000
      : (corner ? 500 : edge ? 14 : 0) - (risky ? 65 : 0) + after.turned.length - 3 * after.moves.length;
    if (score > high) {
      high = score;
      best = move;
    }
  }
  return best;
}

function disc(side, x, y, r) {
  const black = side === 'X';
  return `<g class="rev-disc">
    <circle cx="${x}" cy="${y + 1.7}" r="${r}" fill="${black ? '#050f19' : '#c6c7ac'}"/>
    <circle cx="${x}" cy="${y}" r="${r}" fill="${black ? '#202b36' : '#fff8e4'}" stroke="${black ? '#0e1f2b' : '#ede5cb'}" stroke-width="1.2"/>
    <path d="M${x - r * 0.75} ${y - r * 0.33}q${r * 0.37} ${-r * 0.75} ${r * 1.2} ${-r * 0.36}" fill="none" stroke="${black ? '#445464' : '#fff'}" stroke-linecap="round" stroke-width="${r * 0.15}"/>
  </g>`;
}
const piece = (s) => `<svg viewBox="0 0 40 40" class="coin" aria-hidden="true">${disc(s, 20, 19, 16)}</svg>`;

function cover() {
  const tiles = Array.from({ length: 16 }, (_, i) => {
    const x = 51 + (i % 4) * 22,
      y = 6 + Math.floor(i / 4) * 22;
    const side = ['', '', 'O', '', 'X', 'X', 'X', '', '', 'X', 'O', 'O', '', '', 'X', ''][i];
    return `<rect x="${x}" y="${y}" width="21" height="21" rx="2" fill="#35906b"/>${side ? disc(side, x + 10.5, y + 10, 8) : ''}`;
  }).join('');
  return `<svg viewBox="0 0 190 100" aria-hidden="true"><g transform="rotate(-7 95 50)"><rect x="47" y="2" width="95" height="95" rx="6" fill="#18533e" stroke="#7fc39e"/>${tiles}</g></svg>`;
}
function render(state, { interactive, decor, turn }) {
  const { board, moves, scores, last } = state;
  const labels = Array.from(
    'ABCDEFGH',
    (letter, i) =>
      `<text x="${36 + i * 40}" y="12">${letter}</text><text x="8" y="${39 + i * 40}">${i + 1}</text>`,
  ).join('');
  const cells = board
    .map((s, i) => {
      const x = 36 + (i % 8) * 40,
        y = 36 + Math.floor(i / 8) * 40;
      const hint = interactive && moves.includes(i);
      return `<rect x="${x - 19.4}" y="${y - 19.4}" width="38.8" height="38.8" rx="2" fill="${(i + Math.floor(i / 8)) % 2 ? '#29835f' : '#2e8d68'}"/>
      ${s ? disc(s, x, y - 1, 15) : hint ? `<circle cx="${x}" cy="${y}" r="5" fill="#c9f9a6" stroke="#1e7154"/>` : ''}
      ${last === i ? `<circle cx="${x}" cy="${y}" r="17.7" stroke="#ffe78f" stroke-width="2" fill="none"/>` : ''}`;
    })
    .join('');
  const controls = interactive
    ? moves
        .filter((m) => m !== PASS)
        .map((i) => {
          const n = flips(board, state.next, i).length;
          return `<button data-cell="${i}" style="grid-column:${(i % 8) + 1};grid-row:${Math.floor(i / 8) + 1}" aria-label="Play ${squareName(i)}, flip ${n} ${n === 1 ? 'disc' : 'discs'}"></button>`;
        })
        .join('')
    : '';
  const pass =
    interactive && moves.includes(PASS)
      ? '<button class="button primary pass" data-cell="255">Pass turn</button>'
      : '';
  const table = `<div class="rev-table"><div class="rev-score">
    <span>${piece('X')}Black <b>${scores.X}</b></span><span>${piece('O')}White <b>${scores.O}</b></span></div>
    <div class="rev-grid"><svg viewBox="0 0 352 346" role="img" aria-label="Reversi turn ${turn}. ${board
      .map((s, i) => (s ? squareName(i) + ' ' + color(s) : ''))
      .filter(Boolean)
      .join(', ')}">
    <rect x="14" y="14" width="324" height="324" rx="5" fill="#10533e" stroke="#7eba90" stroke-width="2"/>
    <g text-anchor="middle" font-size="10" fill="#cce3d1">${labels}</g>${cells}</svg>
    <div class="rev-controls">${controls}</div></div>${pass}</div>`;
  return decor
    ? `<div class="arena rev-arena"><div class="orbit orbit-left"></div><div class="orbit orbit-right"></div>${table}</div>`
    : table;
}

export default {
  file: 'reversi.js',
  id: 0xff08,
  key: 'reversi',
  name: 'Reversi',
  version: '1.0.0',
  palette: 'forest',
  icon: 'reversi',
  description: 'Trap and flip rival discs.',
  instructions: [
    'Black starts. Pick a highlighted square that traps one or more opposing discs between your new disc and another of yours.',
    'All trapped lines flip, including diagonals. The gold ring marks the last placement.',
    'If only your opponent can move, pass. When neither player can move, the side with more discs wins.',
  ],
  maxTurns: 119,
  showTurnLimit: false,
  ...byteCodec(63, PASS),
  createState,
  legalMoves,
  applyMove,
  botMove,
  render,
  cover,
  piece,
  describeMove: (move) => (move === PASS ? 'Pass' : squareName(move)),
  isPass: (move) => move === PASS,
  prompt: (state) =>
    state.moves.includes(PASS)
      ? 'No legal square. Pass to your opponent.'
      : color(state.next) + ' to play. Choose a highlighted square.',
  summary: ({ scores }) => `Black ${scores.X} · White ${scores.O}. Neither player can move.`,
};
