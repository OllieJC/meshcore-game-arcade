import { COLS, ROWS, columnName, fourPosition, landing } from './four.js';
import { esc, pixel } from './icons.js';

function counter(x, y, r, s) {
  const mint = s === 'X';
  return `<g class="disc ${mint ? 'mint' : 'amber'}"><circle cx="${x}" cy="${y}" r="${r}" fill="${mint ? '#88e0c7' : '#ffc56e'}"/>
    <circle cx="${x}" cy="${y}" r="${r * 0.68}" fill="none" stroke="${mint ? '#419c87' : '#be843d'}" stroke-width="${r * 0.12}"/>
    ${mint ? `<circle cx="${x}" cy="${y}" r="${r * 0.19}" fill="#398b78"/>` : `<path d="m${x} ${y - r * 0.34} ${r * 0.34} ${r * 0.34} -${r * 0.34} ${r * 0.34} -${r * 0.34} -${r * 0.34}Z" fill="#a87130"/>`}</g>`;
}
export const coin = (s) =>
  `<svg class="coin" viewBox="0 0 40 40" aria-hidden="true">${counter(20, 20, 17, s)}</svg>`;

const center = (i) => [32 + (i % COLS) * 44, 46 + Math.floor(i / COLS) * 44];
export function fourBoard(g, turn, interactive, decor) {
  const { board, win, result, last } = fourPosition(g, turn);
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

function cover(four) {
  if (four) {
    const chips = Array.from({ length: 20 }, (_, i) => {
      const x = 54 + (i % 5) * 21,
        y = 17 + Math.floor(i / 5) * 21;
      const s = ['', '', '', '', '', '', '', '', 'X', '', '', 'O', 'X', 'O', '', 'O', 'X', 'X', 'O', 'X'][i];
      return s ? counter(x, y, 7.8, s) : `<circle cx="${x}" cy="${y}" r="7.8" fill="#1a3336"/>`;
    }).join('');
    return `<svg viewBox="0 0 190 100" aria-hidden="true"><g transform="rotate(7 95 50)"><rect x="39" y="3" width="113" height="92" rx="8" fill="#36595e" stroke="#73938f"/>${chips}</g></svg>`;
  }
  return `<svg viewBox="0 0 190 100" aria-hidden="true"><g transform="rotate(-8 95 50)">
    <path d="M76 7v86M111 7v86M49 35h89M49 66h89" stroke="#887599" stroke-width="2"/>
    <path d="m55 12 15 15m0-15L55 27m30 16 16 16m0-16L85 59" stroke="#caa6f7" stroke-width="6"/>
    <g fill="none" stroke="#ffa476" stroke-width="6"><circle cx="126" cy="20" r="9"/><circle cx="62" cy="50" r="9"/></g></g></svg>`;
}
export function gamePicker(selectedFour, practice) {
  const card = (
    id,
    title,
    caption,
    four,
  ) => `<label class="game-option"><input type="radio" name="game" value="${id}" ${selectedFour === four ? 'checked' : ''}>
    <span class="game-cover ${four ? 'sea' : 'violet'}">${cover(four)}<span class="choice-check">✓</span></span>
    <span class="game-copy"><strong>${title}</strong><small>${caption}</small></span></label>`;
  return `<fieldset class="game-picker"><legend>Choose a game</legend><div>${card('ttt', 'Tic-tac-toe', 'Place three marks in a row.', false)}${card('four', 'Four in a Row', 'Drop discs to connect four.', true)}</div></fieldset>
    ${practice ? `<div class="practice-rival"><span class="avatar O">${pixel('bot', 25)}</span><div><small>Practice opponent</small><strong>Bitbot</strong></div></div>` : ''}`;
}
