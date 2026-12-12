import { coord, mark, pixel } from '../icons.js';
import { byteCodec, alignmentResult, opposite } from './kit.js';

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

function createState() {
  return { board: Array(9).fill(''), result: null, win: null, next: 'X' };
}
const winningLine = (board) =>
  lines.find((line) => board[line[0]] && line.every((i) => board[i] === board[line[0]])) || null;
function legalMoves({ board, result }) {
  return result ? [] : [4, 0, 2, 6, 8, 1, 3, 5, 7].filter((i) => !board[i]);
}
function applyMove(state, move) {
  if (!legalMoves(state).includes(move)) throw Error('Invalid square');
  const board = state.board.slice();
  board[move] = state.next;
  const win = winningLine(board);
  return { board, win, result: alignmentResult(board, move, win), next: opposite(state.next) };
}
function botMove(state) {
  const available = legalMoves(state);
  const winFor = (side) =>
    available.find((i) => {
      const board = state.board.slice();
      board[i] = side;
      return winningLine(board);
    });
  return winFor(state.next) ?? winFor(opposite(state.next)) ?? available[0] ?? null;
}
function render(p, { turn, interactive, decor }) {
  const squares = p.board
    .map((s, i) => {
      const label = `${coord(i)}, ${s || 'empty'}`;
      const tile = `<span class="tile-inner">${s ? mark(s) : ''}</span>`;
      return interactive && !s
        ? `<button class="tile playable" data-cell="${i}" aria-label="Play ${coord(i)}">${tile}</button>`
        : `<div class="tile" role="img" aria-label="${label}">${tile}</div>`;
    })
    .join('');
  let line = '';
  if (p.win) {
    const centers = p.win.map((i) => [((i % 3) + 0.5) * 100, (Math.floor(i / 3) + 0.5) * 100]);
    const [[ax, ay], , [bx, by]] = centers;
    const dx = (bx - ax) * 0.11,
      dy = (by - ay) * 0.11;
    line = `<svg class="winline" viewBox="0 0 300 300" aria-label="${p.result} wins"><line x1="${ax - dx}" y1="${ay - dy}" x2="${bx + dx}" y2="${by + dy}"/></svg>`;
  }
  const grid = `<div class="board" aria-label="Tic-tac-toe board, turn ${turn}">${squares}${line}</div>`;
  if (!decor) return grid;
  return `<div class="arena"><div class="orbit orbit-left"></div><div class="orbit orbit-right"></div>
    <span class="decoration alien">${pixel('bot', 42)}</span><span class="decoration ship">${pixel('ship', 38)}</span>
    <i class="star st1"></i><i class="star st2"></i><i class="star st3"></i>
    <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
    <div class="coordinates"><div class="colcoords"><span>A</span><span>B</span><span>C</span></div>
    <div class="rowcoords"><span>1</span><span>2</span><span>3</span></div>${grid}</div></div>`;
}
function cover() {
  return `<svg viewBox="0 0 190 100" aria-hidden="true"><g transform="rotate(-8 95 50)">
    <path d="M76 7v86M111 7v86M49 35h89M49 66h89" stroke="#887599" stroke-width="2"/>
    <path d="m55 12 15 15m0-15L55 27m30 16 16 16m0-16L85 59" stroke="#caa6f7" stroke-width="6"/>
    <g fill="none" stroke="#ffa476" stroke-width="6"><circle cx="126" cy="20" r="9"/><circle cx="62" cy="50" r="9"/></g></g></svg>`;
}

export default {
  file: 'tic-tac-toe.js',
  id: 0x0010,
  key: 'ttt',
  name: 'Tic-tac-toe',
  version: '1.0.0',
  icon: 'grid',
  palette: 'violet',
  description: 'Place three marks in a row.',
  instructions: [
    'X plays first. Choose any empty square, then your opponent places O.',
    'Connect three marks across, down or diagonally. A full board without a line is a draw.',
  ],
  maxTurns: 9,
  opening: [0, 2, 4, 3],
  ...byteCodec(8),
  createState,
  legalMoves,
  applyMove,
  botMove,
  render,
  cover,
  piece: mark,
  describeMove: coord,
  prompt: ({ next }) => 'Choose an empty square to place your ' + next + '.',
  summary: ({ result }) => (result === 'Draw' ? 'The board is full.' : 'Three in a row!'),
};
