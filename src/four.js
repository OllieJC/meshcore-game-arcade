// Experimental MCGP Four in a Row. The single move byte selects a column.
export const FOUR = 0xff04;
export const COLS = 7,
  ROWS = 6;
export const fourGame = (match) => match?.game === FOUR || match?.localGame === 'four-in-a-row';
export const columnName = (column) => 'ABCDEFG'[column];
export const gameName = (match) => (fourGame(match) ? 'Four in a Row' : 'Tic-tac-toe');

// Pre-alpha local practice records stored the column as a number.
export const moveColumn = (frame) => frame.column ?? parseInt(frame.body, 16);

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

export function fourPosition(match, through = COLS * ROWS) {
  const board = Array(COLS * ROWS).fill('');
  let last = -1;
  for (const frame of match.frames.slice(1, through + 1)) {
    last = landing(board, moveColumn(frame));
    if (last < 0) throw Error('Invalid saved column');
    board[last] = frame.turn % 2 ? 'X' : 'O';
  }
  const win = winningRun(board, last);
  return { board, win, last, result: win ? board[last] : board.every(Boolean) ? 'Draw' : null };
}

// Try winning drops first, cover an immediate threat, then prefer safe central columns.
export function botColumn(match) {
  const { board, result } = fourPosition(match);
  if (result) return null;
  const legal = [3, 2, 4, 1, 5, 0, 6].filter((c) => !board[c]);
  const wouldWin = (board, column, piece) => {
    const index = landing(board, column);
    if (index < 0) return false;
    const next = board.slice();
    next[index] = piece;
    return Boolean(winningRun(next, index));
  };
  const safe = (col) => {
    const next = board.slice();
    next[landing(next, col)] = 'O';
    return !legal.some((reply) => wouldWin(next, reply, 'X'));
  };
  return (
    legal.find((c) => wouldWin(board, c, 'O')) ??
    legal.find((c) => wouldWin(board, c, 'X')) ??
    legal.find(safe) ??
    legal[0]
  );
}
