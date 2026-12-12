import { esc } from '../icons.js';
import { byteCodec, alignmentResult, opposite } from './kit.js';

export const COLS = 7,
  ROWS = 6;
export const columnName = (column) => 'ABCDEFG'[column];

export function landing(board, column) {
  if (!Number.isInteger(column) || column < 0 || column >= COLS) return -1;
  for (let row = ROWS - 1; row >= 0; row--) {
    const index = row * COLS + column;
    if (!board[index]) return index;
  }
  return -1;
}

function winningRun(board, last) {
  if (last < 0) return null;
  const row = Math.floor(last / COLS),
    col = last % COLS;
  for (const [dr, dc] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ]) {
    const run = [last];
    for (const sign of [-1, 1]) {
      for (let step = sign; ; step += sign) {
        const r = row + step * dr,
          c = col + step * dc;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) break;
        const cell = r * COLS + c;
        if (board[cell] !== board[last]) break;
        if (sign < 0) run.unshift(cell);
        else run.push(cell);
      }
    }
    if (run.length >= 4) return run;
  }
  return null;
}

function createState() {
  return { board: Array(COLS * ROWS).fill(''), last: -1, win: null, result: null, next: 'X' };
}
function legalMoves({ board, result }) {
  return result ? [] : [3, 2, 4, 1, 5, 0, 6].filter((c) => !board[c]);
}
function applyMove(state, column) {
  const last = landing(state.board, column);
  if (last < 0 || state.result) throw Error('Invalid column');
  const board = state.board.slice();
  board[last] = state.next;
  const win = winningRun(board, last);
  return { board, last, win, result: alignmentResult(board, last, win), next: opposite(state.next) };
}
// Try winning drops first, cover an immediate threat, then prefer safe central columns.
function botMove(state) {
  const { board, result, next: side } = state;
  if (result) return null;
  const legal = legalMoves(state);
  const wouldWin = (board, column, piece) => {
    const index = landing(board, column);
    if (index < 0) return false;
    const next = board.slice();
    next[index] = piece;
    return Boolean(winningRun(next, index));
  };
  const safe = (col) => {
    const next = board.slice();
    next[landing(next, col)] = side;
    return !legal.some((reply) => wouldWin(next, reply, opposite(side)));
  };
  return (
    legal.find((c) => wouldWin(board, c, side)) ??
    legal.find((c) => wouldWin(board, c, opposite(side))) ??
    legal.find(safe) ??
    legal[0]
  );
}

function counter(x, y, r, s) {
  const mint = s === 'X';
  return `<g class="disc ${mint ? 'mint' : 'amber'}"><circle cx="${x}" cy="${y}" r="${r}" fill="${mint ? '#88e0c7' : '#ffc56e'}"/>
    <circle cx="${x}" cy="${y}" r="${r * 0.68}" fill="none" stroke="${mint ? '#419c87' : '#be843d'}" stroke-width="${r * 0.12}"/>
    ${mint ? `<circle cx="${x}" cy="${y}" r="${r * 0.19}" fill="#398b78"/>` : `<path d="m${x} ${y - r * 0.34} ${r * 0.34} ${r * 0.34} -${r * 0.34} ${r * 0.34} -${r * 0.34} -${r * 0.34}Z" fill="#a87130"/>`}</g>`;
}
export const coin = (s) =>
  `<svg class="coin" viewBox="0 0 40 40" aria-hidden="true">${counter(20, 20, 17, s)}</svg>`;

const center = (i) => [32 + (i % COLS) * 44, 46 + Math.floor(i / COLS) * 44];
function render(state, { turn, interactive, decor }) {
  const { board, win, result, last } = state;
  const rows = Array.from({ length: ROWS }, (_, row) =>
    board
      .slice(row * COLS, (row + 1) * COLS)
      .map((s) => (s === 'X' ? 'mint' : s === 'O' ? 'amber' : 'empty'))
      .join(', '),
  );
  const holes = board
    .map((s, i) => {
      const [x, y] = center(i);
      return s
        ? counter(x, y, 17, s) +
            (i === last && !win
              ? '<circle cx="' +
                x +
                '" cy="' +
                y +
                '" r="19" fill="none" stroke="#fff5ce" stroke-width="1.6"/>'
              : '')
        : `<circle cx="${x}" cy="${y}" r="17" fill="#192f34" stroke="#527078" stroke-width="1.3"/>`;
    })
    .join('');
  let line = '';
  if (win) {
    const [x1, y1] = center(win[0]),
      [x2, y2] = center(win.at(-1));
    line = `<line class="four-win" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff5ce" stroke-width="5" stroke-linecap="round"/>`;
  }
  const labels = [...'ABCDEFG']
    .map(
      (l, i) =>
        `<text x="${center(i)[0]}" y="13" text-anchor="middle" fill="#c1d8d4" font-size="10">${l}</text>`,
    )
    .join('');
  const graphic = `<svg viewBox="0 0 328 303" role="img" aria-label="${esc('Four in a Row, turn ' + turn + (result ? ', ' + result : '') + '. ' + rows.join('; '))}">
    <rect x="3" y="24" width="322" height="266" rx="16" fill="#213d42" stroke="#719a96" stroke-width="1.5"/>
    <rect x="6" y="21" width="316" height="263" rx="14" fill="#38575c" stroke="#73938f"/>
    <path d="M12 286h35v9H6v-4zm269 0h35l6 5v4h-41z" fill="#81a6a0"/>
    ${labels}${holes}${line}</svg>`;
  const columnControl = (_, c) => {
    const target = landing(board, c);
    const preview =
      target < 0 ? '' : `<span class="ghost-disc" style="top:${(100 * center(target)[1]) / 303}%"></span>`;
    return `<button data-column="${c}" aria-label="Drop in column ${columnName(c)}" ${target < 0 ? 'disabled' : ''}>${preview}</button>`;
  };
  const controls = interactive
    ? `<div class="drop-controls ${turn % 2 ? 'amber' : 'mint'}">${Array.from({ length: COLS }, columnControl).join('')}</div>`
    : '';
  const rack = `<div class="four-rack">${graphic}${controls}</div>`;
  return decor
    ? `<div class="arena four-arena"><div class="orbit orbit-left"></div><div class="orbit orbit-right"></div><span class="corner tl"></span><span class="corner br"></span>${rack}</div>`
    : rack;
}

function cover() {
  const chips = Array.from({ length: 20 }, (_, i) => {
    const x = 54 + (i % 5) * 21,
      y = 17 + Math.floor(i / 5) * 21;
    const s = ['', '', '', '', '', '', '', '', 'X', '', '', 'O', 'X', 'O', '', 'O', 'X', 'X', 'O', 'X'][i];
    return s ? counter(x, y, 7.8, s) : `<circle cx="${x}" cy="${y}" r="7.8" fill="#1a3336"/>`;
  }).join('');
  return `<svg viewBox="0 0 190 100" aria-hidden="true"><g transform="rotate(7 95 50)"><rect x="39" y="3" width="113" height="92" rx="8" fill="#36595e" stroke="#73938f"/>${chips}</g></svg>`;
}
export default {
  file: 'four-in-a-row.js',
  id: 0xff04,
  key: 'four',
  name: 'Four in a Row',
  version: '1.0.0',
  icon: 'four',
  palette: 'sea',
  description: 'Drop discs to connect four.',
  instructions: [
    'Mint starts. Choose a column and your disc drops into its lowest empty space.',
    'Connect four horizontally, vertically or diagonally. A column holds six discs.',
  ],
  maxTurns: COLS * ROWS,
  ...byteCodec(COLS - 1),
  createState,
  legalMoves,
  applyMove,
  botMove,
  render,
  cover,
  piece: coin,
  describeMove: (c) => 'column ' + columnName(c),
  prompt: ({ next }) => 'Choose a column to drop ' + (next === 'X' ? 'a mint' : 'an amber') + ' disc.',
  summary: ({ result }) => (result === 'Draw' ? 'The board is full.' : 'Four connected discs!'),
};
