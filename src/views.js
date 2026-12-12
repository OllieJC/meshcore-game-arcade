import { icon, pixel, coord, esc, mark } from './icons.js';
import { gameId, position, role } from './protocol.js';
import { fourGame, moveColumn, columnName, gameName } from './four.js';
import { fourBoard, coin } from './four-view.js';
const piece = (g, s) => (fourGame(g) ? coin(s) : mark(s));
const moveLabel = (g, f) =>
  fourGame(g) ? 'column ' + columnName(moveColumn(f)) : coord(parseInt(f.body, 16));
export const typeHex = (n) => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
const two = (n) => String(n).padStart(2, '0');
const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const badge = (g, s) => `<span class="mark-badge ${s}">${piece(g, s)}</span>`;

export function status(v) {
  const { g, self, who } = v,
    { result } = position(g);
  const next = role(g.frames.length);
  if (g.conflict != null)
    return [
      'Match paused',
      'Conflicting records for turn ' + g.conflict + '. Compare histories or start a fresh match.',
    ];
  if (result === 'Draw') return ['Draw', 'The board is full. Start a new game to play again.'];
  if (result)
    return [
      g[result] === self ? 'You won!' : who(g[result]) + ' won!',
      fourGame(g)
        ? 'Four connected discs. Start a new game for a rematch.'
        : 'Three in a row. Start a new game for a rematch.',
    ];
  const four = fourGame(g);
  if (g.provisional) return ['Joining match', 'Waiting for the opener to confirm your first move.'];
  if (!g.X && g.O === self) return ['Invitation open', 'Waiting for a contact to make the opening move.'];
  if (!g.X)
    return [
      'Open invitation',
      four ? 'Drop a mint disc to join this game.' : 'Choose an empty square to join this game as X.',
    ];
  if (!g.open && g.pending?.turn === 0)
    return ['Inviting opponent', 'Waiting for the setup acknowledgement.'];
  if (![g.X, g.O].includes(self)) return ['Spectating', who(g[next]) + ' plays next.'];
  if (four)
    return g[next] === self
      ? ['Your turn', 'Choose a column to drop ' + (next === 'X' ? 'a mint' : 'an amber') + ' disc.']
      : ['Their turn', who(g[next]) + ' is choosing a column.'];
  if (g[next] === self) return ['Your turn', 'Choose an empty square to place your ' + next + '.'];
  return ['Their turn', 'Waiting for ' + who(g[next]) + ' to place ' + next + '.'];
}
export function canPlay(v) {
  if (!v.g) return false;
  const s = status(v)[0];
  return ['Your turn', 'Open invitation'].includes(s) && !v.busy;
}
export function board(g, turn, interactive = false, decor = false) {
  if (fourGame(g)) return fourBoard(g, turn, interactive, decor);
  const p = position(g, turn);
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
function players(v) {
  const { g, who, self } = v,
    next = role(g.frames.length),
    ended = position(g).result;
  return `<section class="panel players"><div class="small-head">${icon('players')}<h3>Players</h3></div>
    ${['X', 'O']
      .map(
        (
          s,
        ) => `<div class="player"><div class="avatar ${s}">${pixel(g[s] === self ? 'pilot' : 'bot', 29)}</div>
    <div class="player-name"><strong>${esc(g[s] ? who(g[s]) : 'Open seat')}</strong><small>${g[s] === self ? 'Your station' : v.demo ? 'Practice opponent' : 'Mesh contact'}</small></div>
    ${next === s && !ended ? '<i class="turn-dot" title="Next to move"></i>' : ''}${badge(g, s)}</div>`,
      )
      .join('')}</section>`;
}
function log(v) {
  const { g, who } = v,
    rows = g.frames.slice(1).reverse();
  return `<section class="panel log"><div class="small-head">${icon('log')}<h3>Move log</h3><span class="count">${two(rows.length)}</span></div>
    <div class="logrows">${
      rows.length
        ? rows
            .map(
              (f) => `<div class="logrow"><span class="move-no">${two(f.turn)}</span>
      ${badge(g, role(f.turn))}<span><b>${esc(who(g[role(f.turn)]))}</b> played <b>${moveLabel(g, f)}</b></span>${f.signature ? '<small class="verified-turn" title="Ed25519 signature verified">Signed</small>' : ''}</div>`,
            )
            .join('')
        : '<p class="muted zero">The first move will appear here.</p>'
    }</div>
    <button class="textaction" data-view="replay">${icon('replay', 15)} Open replay ${icon('arrow', 15)}</button></section>`;
}
function matchHeader(v, replay = false) {
  const { g } = v;
  return `<div class="cardhead"><div class="game-glyph">${icon(replay ? 'replay' : fourGame(g) ? 'four' : 'grid', 22)}</div>
    <div><div class="micro">${fourGame(g) ? 'EXPERIMENTAL' : 'GAME'} ${typeHex(gameId(g))}</div><h2>${replay ? gameName(g) + ' replay' : gameName(g)}</h2></div>
    <span class="pill ${position(g).result ? 'finished' : ''}"><i></i>${esc(replay ? 'Replay' : status(v)[0])}</span></div>`;
}
function delivery(g) {
  if (!g.pending) return '';
  const exhausted = g.pending.attempt >= 3;
  return `<div class="delivery">${exhausted ? 'Unconfirmed after four attempts.' : 'Awaiting acknowledgement.'}
    ${!exhausted ? '<button class="textaction" data-retry>Retry turn</button>' : ''}</div>`;
}
export function gameView(v) {
  const { g } = v,
    n = g.frames.length - 1,
    [title, hint] = status(v);
  return `<div class="layout ${v.docked ? 'with-chat' : ''}"><section class="panel gamecard">${matchHeader(v)}${board(g, n, canPlay(v), true)}
    <div class="boardbottom"><div class="turnicon">${position(g).result ? icon('trophy', 24) : piece(g, role(n + 1))}</div>
    <div><strong>${esc(title)}</strong><p>${esc(hint)}</p></div><div class="counter"><span>TURN</span><b>${two(n + (position(g).result ? 0 : 1))}<em> / ${fourGame(g) ? '42' : '09'}</em></b></div></div>
    ${delivery(g)}</section>${v.docked ? chatPanel(v, true) : ''}<aside>${players(v)}${log(v)}</aside></div>`;
}
export function replayView(v) {
  const { g, replayTurn: n } = v,
    max = g.frames.length - 1,
    f = g.frames[n],
    s = role(n);
  return `<div class="layout ${v.docked ? 'with-chat' : ''}"><section class="panel gamecard">${matchHeader(v, true)}${board(g, n, false, true)}
    <div class="replay-controls"><button class="square primary" data-playback aria-label="${v.playing ? 'Pause' : 'Play'} replay" ${!max ? 'disabled' : ''}>${icon(v.playing ? 'pause' : 'play', 17)}</button>
    <button class="square" data-step="-1" aria-label="Previous turn" ${!n ? 'disabled' : ''}>${icon('prev')}</button>
    <input type="range" min="0" max="${max}" value="${n}" id="scrub" aria-label="Replay turn">
    <button class="square" data-step="1" aria-label="Next turn" ${n >= max ? 'disabled' : ''}>${icon('next')}</button><span class="mono">${two(n)} / ${two(max)}</span></div></section>
    ${v.docked ? chatPanel(v, true) : ''}<aside><section class="panel timeline"><div class="small-head">${icon('layers')}<h3>Timeline</h3></div>
    <div class="timeline-list">${g.frames.map((a, i) => `<button class="timeline-row ${i === n ? 'selected' : ''}" data-jump="${i}"><span class="move-no">${two(i)}</span>${i ? badge(g, role(i)) : icon('game', 21)}<span>${i ? esc(v.who(g[role(i)])) + ' · ' + moveLabel(g, a) : 'Opening board'}</span></button>`).join('')}</div></section>
    <div class="replay-note"><strong>${n ? 'Turn ' + two(n) : 'Opening board'}</strong><p>${n ? esc(v.who(g[s])) + ' played ' + moveLabel(g, f) + '.' : 'The match begins with an empty board.'}</p></div></aside></div>`;
}
function chatPanel(v, compact = false) {
  const { g, route, events } = v;
  const thread = events
    .map((e) => {
      if (e.kind === 'text')
        return `<div class="msg ${e.unread ? 'unread' : ''}" ${e.id ? 'data-message="' + esc(e.id) + '"' : ''}><span class="chatavatar ${e.mine ? 'X' : 'O'}">${pixel(e.mine ? 'pilot' : 'bot', 21)}</span><div class="msgtext"><div><b>${esc(e.author)}</b><time>${time(e.at)}</time></div><p>${esc(e.text)}</p></div></div>`;
      const match = e.g,
        i = e.turn,
        s = role(i),
        latest = g?.uid === match.uid && i === match.frames.length - 1;
      if (compact)
        return `<div class="chat-turn">${i ? badge(match, s) : icon('game', 17)}<span>${i ? esc(v.who(match[s])) + ' played ' + moveLabel(match, match.frames[i]) : gameName(match) + ' opened'}</span></div>`;
      return `<article class="snapshot"><div class="snapshot-head"><span>${icon('game', 17)} <b>${gameName(match)}</b></span><span class="micro">MATCH ${typeHex(match.id)}</span></div>
      <div class="snapbody">${board(match, i, latest && canPlay(v))}<div><div class="micro">TURN ${two(i)}</div>
      <h3>${i ? esc(v.who(match[s])) + ' played ' + moveLabel(match, match.frames[i]) : 'Match opened'}</h3>
      <p>${latest ? esc(status(v)[0]) : position(match, i).result ? 'Final board' : 'Board snapshot'}</p>
      <button class="textaction" data-match="${match.uid}">View board ${icon('arrow', 14)}</button></div></div></article>`;
    })
    .join('');
  return `<section class="panel chatcard ${compact ? 'docked-chat' : ''}"><div class="cardhead"><div class="game-glyph">${icon('chat', 21)}</div><div><div class="micro">${compact ? 'TABLE CHAT' : v.demo ? 'PRACTICE' : route.kind === 'dm' ? 'DIRECT MESSAGE' : 'CHANNEL'}</div><h2>${esc(route.name)}</h2></div><button type="button" data-mark-read class="read-action" ${v.routeUnread ? '' : 'hidden'}>Mark read</button></div>
    ${v.inboxPaused ? '<div class="inbox-note">Radio inbox paused <button data-settings class="textaction">Settings</button></div>' : ''}
    <div class="thread" tabindex="0" aria-label="Conversation and turn history">${thread || '<div class="empty-copy">Send the first message in this conversation.</div>'}</div>
    <form class="composer" id="composer"><input id="message" autocomplete="off" placeholder="Write a message…" aria-label="Message"><button class="square primary" aria-label="Send message">${icon('send', 19)}</button></form></section>`;
}
export function chatView(v) {
  const { g, route } = v;
  return `<div class="layout">${chatPanel(v)}
    <aside>${g ? players(v) : ''}<section class="panel context"><div class="small-head">${icon('radio')}<h3>Conversation</h3></div><dl><dt>Destination</dt><dd>${esc(route.name)}</dd><dt>Outer data type</dt><dd>${typeHex(v.outer)}</dd></dl><button class="textaction" data-settings>Change settings ${icon('arrow', 15)}</button></section></aside></div>`;
}
export function emptyView(v) {
  const panel = `<section class="panel empty"><div class="empty-glyph">${icon('game', 42)}</div><h2>No match yet</h2><p>Start a game here or wait for an invitation.</p><button class="button primary" data-new>${icon('plus')} New game</button></section>`;
  return v.docked ? '<div class="layout with-chat">' + panel + chatPanel(v, true) + '</div>' : panel;
}
