const paths = {
  library:
    '<rect x="3" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/>',
  reversi: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18V3" fill="currentColor"/>',
  four: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 15h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.8"/>',
  game: '<path d="M6 7h12a3 3 0 0 1 3 2.6l1 6.5a2.4 2.4 0 0 1-4.1 2l-3-3.1H9l-3 3.1a2.4 2.4 0 0 1-4.1-2l1-6.5A3 3 0 0 1 6 7Z"/><path d="M6 11h5m-2.5-2.5v5"/><circle cx="15" cy="11.5" r=".7"/><circle cx="18" cy="10" r=".7"/>',
  chat: '<path d="M20 14a3 3 0 0 1-3 3H9l-5 4v-4a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3Z"/><path d="M7 9h8M7 12h5"/>',
  replay: '<path d="M4 11a8 8 0 1 1 1.5 6M4 5v6h6"/><path d="m11 8 5 4-5 3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  settings:
    '<path d="m10 3-.7 2.1-2 .9-2.1-.5-2 3.4 1.5 1.7v2.8l-1.5 1.7 2 3.4 2.1-.5 2 .9.7 2.1h4l.7-2.1 2-.9 2.1.5 2-3.4-1.5-1.7v-2.8l1.5-1.7-2-3.4-2.1.5-2-.9L14 3z"/><circle cx="12" cy="12" r="3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  moon: '<path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor"/>',
  plug: '<path d="M8 2v5m8-5v5M5 7h14v3a7 7 0 0 1-14 0zm7 10v5"/>',
  radio:
    '<circle cx="12" cy="11" r="2"/><path d="M7.8 6.8a6 6 0 0 0 0 8.5m8.4-8.5a6 6 0 0 1 0 8.5M5 4a10 10 0 0 0 0 14M19 4a10 10 0 0 1 0 14m-7-5v8"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  log: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>',
  players:
    '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  prev: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  play: '<path d="m7 4 13 8-13 8Z" fill="currentColor"/>',
  pause: '<path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor"/>',
  send: '<path d="m21 3-6.8 18-3.7-7.5L3 10zm0 0L10.5 13.5"/>',
  usb: '<path d="M12 21V3m-3 3 3-3 3 3M12 16l-6-4V9m6 4 6-4V6"/><circle cx="6" cy="8" r="1"/><path d="M17 4h2v2h-2z"/>',
  bluetooth: '<path d="m7 6 10 11-5 4V3l5 4L7 18"/>',
  tcp: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  trophy: '<path d="M7 3h10v6a5 5 0 0 1-10 0zm0 2H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 2v5m-4 2h8"/>',
};
export function icon(name, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || '') +
    '</svg>'
  );
}
const pixels = {
  pad: [
    '00000000000000',
    '00111111111100',
    '01111111111110',
    '11110111111111',
    '11000111011011',
    '11110111110111',
    '11111111111111',
    '11110000001111',
    '01100000000110',
  ],
  bot: [
    '001000100',
    '000101000',
    '001111100',
    '011010110',
    '111111111',
    '101111101',
    '101000101',
    '000101000',
    '001000100',
  ],
  pilot: [
    '000111000',
    '001111100',
    '011111110',
    '011000110',
    '011010110',
    '001111100',
    '000111000',
    '001111100',
    '011101110',
  ],
  ship: [
    '000010000',
    '000111000',
    '000111000',
    '001111100',
    '101101101',
    '111111111',
    '111010111',
    '100010001',
  ],
};
export function pixel(name, size = 30) {
  const p = pixels[name],
    d = p
      .flatMap((row, y) =>
        Array.from(row, (c, x) => (c === '1' ? 'M' + x + ' ' + y + 'h1v1h-1z' : '')).filter(Boolean),
      )
      .join('');
  return (
    '<svg class="pixel" aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="-1 -1 ' +
    (p[0].length + 2) +
    ' ' +
    (p.length + 2) +
    '" fill="currentColor" shape-rendering="crispEdges"><path d="' +
    d +
    '"/></svg>'
  );
}
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
export const coord = (cell) => 'ABC'[cell % 3] + (Math.floor(cell / 3) + 1);
export function mark(s) {
  const shape = s === 'X' ? '<path d="m8 8 24 24m0-24L8 32"/>' : '<circle cx="20" cy="20" r="14"/>';
  return (
    '<svg aria-hidden="true" class="mark ' +
    s +
    '" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="square">' +
    shape +
    '</svg>'
  );
}
