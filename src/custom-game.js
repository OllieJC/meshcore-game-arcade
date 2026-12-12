import { esc, mark } from './icons.js';
import { byteCodec, opposite } from './games/kit.js';
import { experimental } from './game-registry.js';

const plain = (s, n) => typeof s === 'string' && s.trim().length > 0 && s.length <= n;
const validSide = (s) => s === 'X' || s === 'O';
const invalid = (msg) => {
  throw Error('Invalid game module. ' + msg);
};

function validate(output) {
  const { state, result, moves, labels, bot, view } = output;
  if (!validSide(state?.next) || ![null, 'X', 'O', 'Draw'].includes(result))
    invalid('Check next player and result.');
  if (
    !Array.isArray(moves) ||
    moves.length > 100 ||
    new Set(moves).size !== moves.length ||
    !moves.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ||
    (result === null ? !moves.includes(bot) : moves.length !== 0)
  )
    invalid('Check legal moves and bot.');
  if (!Array.isArray(labels) || labels.length !== moves.length || !labels.every((s) => plain(s, 48)))
    invalid('Check move labels.');
  if (
    !Number.isInteger(view?.columns) ||
    view.columns < 1 ||
    view.columns > 10 ||
    !Array.isArray(view.cells) ||
    view.cells.length < 1 ||
    view.cells.length > 100 ||
    view.cells.length % view.columns !== 0 ||
    !plain(view.prompt, 120)
  )
    invalid('Check the grid and prompt.');
  const targets = new Set();
  for (const cell of view.cells) {
    if (
      typeof cell?.label !== 'string' ||
      cell.label.length > 18 ||
      (cell.side != null && !validSide(cell.side)) ||
      (cell.move != null && !moves.includes(cell.move))
    )
      invalid('Invalid cell.');
    if (cell.move != null) targets.add(cell.move);
  }
  if (targets.size !== moves.length) invalid('Each legal move needs a button.');
  return { ...output, next: state.next };
}

// Rendering stays in the host. A guest supplies short text, role colours and
// validated numeric moves, never HTML, CSS, handlers or network addresses.
function render({ view }, { interactive, decor }) {
  const tiles = view.cells
    .map(({ move, label, side }) => {
      const tag = interactive && move != null ? 'button' : 'span';
      const attrs = tag === 'button' ? 'type="button" data-cell="' + move + '"' : '';
      return (
        '<' + tag + ' class="custom-cell ' + (side ?? '') + '" ' + attrs + '>' + esc(label) + '</' + tag + '>'
      );
    })
    .join('');
  const grid = '<div class="custom-grid" style="--columns:' + view.columns + '">' + tiles + '</div>';
  return decor ? '<div class="arena">' + grid + '</div>' : grid;
}

export async function importGame(source) {
  if (typeof source !== 'string' || source.length > 65536)
    invalid('Choose a single JavaScript file up to 64 KB.');
  const { loadRuntime, compute } = await import('./module-vm.js').catch(() => {
    throw Error('Custom games need the built app. Run npm ci and npm start, or open the hosted version.');
  });
  const engine = await loadRuntime();
  // Local history discriminator. Peers still agree on the module out of band.
  const revision = crypto.subtle
    ? Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))),
        (n) => n.toString(16).padStart(2, '0'),
      ).join('')
    : 'lan-' +
      Array.from(source)
        .reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261)
        .toString(16);
  const first = validate(compute(engine, source, null, null));
  if (!Array.isArray(first.meta)) invalid('Missing metadata.');
  const [id, name, version, description, instructions, maxTurns] = first.meta;
  if (!Number.isInteger(id) || !experimental(id)) invalid('Choose an experimental ID from 0xFF00 to 0xFFFE.');
  if (
    !plain(name, 32) ||
    !plain(description, 100) ||
    !plain(version, 16) ||
    !Number.isInteger(maxTurns) ||
    maxTurns < 1 ||
    maxTurns > 120 ||
    !Array.isArray(instructions) ||
    !instructions.length ||
    instructions.length > 6 ||
    !instructions.every((s) => plain(s, 240))
  )
    invalid('Check the game metadata.');
  if (first.result !== null || first.next !== 'X') invalid('X must have the opening move.');
  const cache = new WeakMap();
  function applyMove(state, move) {
    if (!state.moves.includes(move)) invalid('Illegal move.');
    if (!cache.has(state)) cache.set(state, new Map());
    const children = cache.get(state);
    if (!children.has(move)) {
      const child = validate(compute(engine, source, state.state, move));
      if (child.next !== opposite(state.next)) invalid('Players must alternate.');
      children.set(move, child);
    }
    return children.get(move);
  }
  // Exercise the first transition before saving or registering any code.
  applyMove(first, first.bot);
  return {
    id,
    name,
    description,
    version,
    maxTurns,
    revision,
    instructions,
    source,
    custom: true,
    key: 'custom-' + id,
    ...byteCodec(255),
    createState: () => first,
    legalMoves: (s) => s.moves,
    applyMove,
    botMove: (s) => s.bot,
    piece: mark,
    icon: 'library',
    palette: 'violet',
    render,
    describeMove: (m, state) => state.labels[state.moves.indexOf(m)] ?? String(m),
    prompt: (s) => s.view.prompt,
    summary: (s) => s.view.prompt,
    cover: () =>
      '<svg viewBox="0 0 190 100" aria-hidden="true"><g transform="rotate(-6 95 50)"><rect x="44" y="13" width="102" height="74" rx="10" fill="#58427c" stroke="#ba9bea"/><text x="95" y="61" fill="#f6dc97" text-anchor="middle" font-size="31" font-weight="bold">{ JS }</text></g></svg>',
  };
}
