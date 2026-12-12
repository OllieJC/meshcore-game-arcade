// Moves are hex strings in saved MCGP frames. Reject bad input before encoding.
export function byteCodec(max, extra) {
  const valid = (n) => Number.isInteger(n) && ((n >= 0 && n <= max) || n === extra);
  return {
    encodeMove(move) {
      if (!valid(move)) return null;
      return move.toString(16).padStart(2, '0');
    },
    decodeMove(body) {
      if (typeof body !== 'string' || !/^[0-9a-f]{2}$/i.test(body)) return null;
      const n = parseInt(body, 16);
      return valid(n) ? n : null;
    },
  };
}

export const opposite = (side) => (side === 'X' ? 'O' : 'X');
export const role = (turn) => (turn % 2 ? 'X' : 'O');
export const alignmentResult = (board, last, win) =>
  win ? board[last] : board.every(Boolean) ? 'Draw' : null;
