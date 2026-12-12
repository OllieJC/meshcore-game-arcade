// Example for Game manager → Add game. Save this file and import it unchanged.
export default {
  id: 0xff15,
  name: 'Take Away',
  version: '1.0.0',
  description: 'Take the last star to win.',
  instructions: [
    'Start with 15 stars. Take one, two or three each turn.',
    'Whoever takes the last star wins.',
  ],
  maxTurns: 15,
  createState() {
    return { remaining: 15, next: 'X' };
  },
  legalMoves(state) {
    return [1, 2, 3].filter((n) => n <= state.remaining);
  },
  applyMove(state, count) {
    return { remaining: state.remaining - count, next: state.next === 'X' ? 'O' : 'X' };
  },
  getResult(state) {
    if (state.remaining) return null;
    return state.next === 'X' ? 'O' : 'X';
  },
  botMove(state) {
    return state.remaining % 4 || 1;
  },
  describeMove(count) {
    return count === 1 ? '1 star' : count + ' stars';
  },
  render(state) {
    const stars = Array.from({ length: 15 }, (_, i) => ({ label: i < state.remaining ? '★' : '·' }));
    const buttons = [1, 2, 3].map((n) =>
      n <= state.remaining ? { label: 'Take ' + n, move: n, side: state.next } : { label: '' },
    );
    return {
      columns: 3,
      cells: [...stars, ...buttons],
      prompt: state.remaining
        ? state.remaining + ' stars left. How many will you take?'
        : 'The last star is gone.',
    };
  },
};
