import {
  accept,
  action,
  bytes,
  decode,
  encode,
  freshId,
  gameId,
  supportedGame,
  localRecordId,
  legalTransition,
  position,
  prefix,
  verify,
} from './protocol.js';
import {
  register,
  unregister,
  availableMatch,
  restoreCustomMatches,
  catalogue,
  defaultGame,
  gameFor,
  getGame,
  gameName,
  experimental,
} from './game-registry.js';
import { importGame } from './custom-game.js';
import {
  addGameView,
  gamePicker,
  library,
  enabledGames,
  acceptsInvitation,
  updatePicker,
  gameDetails,
} from './game-manager.js';
import { Radio } from './radio.js';
import { esc, icon, pixel } from './icons.js';
import { canPlay, chatView, emptyView, gameView, replayView, typeHex } from './views.js';

const $ = (s) => document.querySelector(s);
const ME = '0123abcd'.padEnd(64, '0'),
  BOT = 'b07b07a0'.padEnd(64, '1');
const demoChannels = [{ key: 'practice', slot: 0, name: 'Practice channel' }];
const demoContacts = [{ key: BOT, name: 'Bitbot' }];
const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem('mesh-arcade.1.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => localStorage.setItem('mesh-arcade.1.' + key, JSON.stringify(value));
const prefs = load('preferences', { theme: 'auto', outer: 65535, routes: {} });
let radio,
  self = ME,
  db,
  route,
  selected,
  view = 'game',
  replayTurn = 0,
  playback,
  noticeTimer,
  botTimer;
let busy = false,
  connecting = false,
  bridge = false,
  activeDialog,
  draft = '';
const acksInFlight = new Set();
const wideScreen = matchMedia('(min-width: 1180px)');
const docked = () => wideScreen.matches && view !== 'chat';
const demo = () => self === ME && !radio;
const channels = () => (radio ? radio.channels : demoChannels);
const contacts = () => (radio ? radio.contacts : demoContacts);
function destinations() {
  const all = [
    ...channels().map((c) => ({ ...c, kind: 'channel' })),
    ...contacts().map((c) => ({ ...c, kind: 'dm' })),
  ];
  for (const peer of Object.keys(db?.unresolved || {})) {
    if (!contacts().some((c) => c.key.startsWith(peer)))
      all.push({ kind: 'dm', key: peer, name: 'Contact ' + peer.toUpperCase() });
  }
  return all;
}
const routeId = (r) => r.kind + '/' + r.key;
const scopeOf = (r, outer = prefs.outer) => routeId(r) + '/' + outer;
const matches = () => db.games.filter((g) => g.scope === scopeOf(route) && availableMatch(g));
const current = () => matches().find((g) => g.uid === selected) || matches().at(-1);
const who = (key) =>
  key === self
    ? 'You'
    : contacts().find((c) => c.key === key)?.name || (key ? key.slice(0, 8).toUpperCase() : 'Open seat');
const persist = () => save('station.' + self, db);
const remember = () => save('preferences', prefs);
const dialog = $('#dialog'),
  body = $('#dialog-body');
function notice(text) {
  $('#notice').textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($('#notice').textContent = ''), 6500);
}
function report(error) {
  const text = error?.message || String(error);
  if (dialog.open && $('#dialog-error')) $('#dialog-error').textContent = text;
  else notice(text);
}
function stopPlayback() {
  clearInterval(playback);
  playback = null;
}
function chooseRoute() {
  const all = destinations();
  route = all.find((r) => routeId(r) === prefs.routes[self]) ||
    all[0] || { kind: 'none', name: 'No destination', key: 'none' };
  selected = db.selection?.[scopeOf(route)];
}
function useStation() {
  clearTimeout(botTimer);
  stopPlayback();
  draft = '';
  if ($('#message')) $('#message').value = '';
  db = load('station.' + self, { games: [], messages: [], selection: {} });
  if (restoreCustomMatches(db.games))
    notice('Some custom matches could not be replayed. Their moves are still saved.');
  chooseRoute();
  if (demo() && !db.seeded && !db.games.length) {
    // A saved opening position makes the three presentations immediately explorable.
    const scope = scopeOf(route),
      at = Date.now() - 240000,
      id = 0x1a2b;
    const init = action(id, ME, BOT, 0);
    const g = accept(db.games, scope, init, ME, BOT, ME, true, at).g;
    accept(db.games, scope, { ...action(id, BOT, ME, 0), ack: true }, BOT, ME, ME, false, at);
    defaultGame.opening.forEach((cell, i) => {
      const x = i % 2 === 0,
        from = x ? ME : BOT,
        to = x ? BOT : ME;
      accept(db.games, scope, action(id, from, to, i + 1, cell), from, to, ME, x, at + (i + 1) * 50000);
    });
    db.seeded = true;
    selected = g.uid;
    persist();
  }
  replayTurn = current()?.frames.length - 1 || 0;
  render();
  if (demo()) resumePractice();
}
function setSelected(g) {
  if (!g) return;
  selected = g.uid;
  db.selection ||= {};
  db.selection[g.scope] = g.uid;
}
function onRoute(message, r) {
  return message.route === routeId(r) || (r.kind === 'dm' && message.route === 'dm/' + r.key.slice(0, 12));
}
function unreadCount(r) {
  return db.messages.filter((m) => m.unread && (!r || onRoute(m, r))).length;
}
function state() {
  const g = current(),
    events = db.messages.filter((m) => onRoute(m, route));
  if (view === 'chat' || docked())
    for (const m of matches())
      for (const f of m.frames) events.push({ kind: 'game', at: f.at, turn: f.turn, g: m });
  events.sort((a, b) => a.at - b.at);
  return {
    g,
    who,
    self,
    route,
    docked: docked(),
    routeUnread: unreadCount(route),
    inboxPaused: !!radio && prefs.inboxPaused,
    events,
    busy,
    demo: demo(),
    outer: prefs.outer,
    replayTurn,
    playing: Boolean(playback),
  };
}
function updateReadControls() {
  const total = unreadCount();
  const badge = $('#chat-unread');
  if (badge) {
    badge.hidden = !total;
    badge.textContent = String(total);
  }
  const button = $('[data-mark-read]');
  if (button) button.hidden = !unreadCount(route);
}
let readObserver;
function observeMessages() {
  readObserver?.disconnect();
  if (prefs.readMode === 'manual' || dialog.open || document.hidden || !document.hasFocus()) return;
  const station = db;
  readObserver = new IntersectionObserver(
    (entries, observer) => {
      if (
        station !== db ||
        observer !== readObserver ||
        dialog.open ||
        document.hidden ||
        !document.hasFocus() ||
        prefs.readMode === 'manual'
      )
        return;
      let changed = false;
      for (const e of entries) {
        if (!e.isIntersecting || !e.target.isConnected) continue;
        const msg = db.messages.find((m) => m.id === e.target.dataset.message && onRoute(m, route));
        if (!msg?.unread) continue;
        msg.unread = false;
        e.target.classList.remove('unread');
        observer.unobserve(e.target);
        changed = true;
      }
      if (changed) {
        persist();
        updateReadControls();
      }
    },
    { threshold: 0.15 },
  );
  document.querySelectorAll('.msg.unread').forEach((el) => readObserver.observe(el));
}
function markConversationRead() {
  for (const m of db.messages) if (onRoute(m, route)) m.unread = false;
  persist();
  render();
}
function followReplay() {
  const list = $('.timeline-list'),
    row = list?.querySelector('.selected');
  if (row) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
}
function render() {
  const oldThread = $('.thread'),
    atBottom = !oldThread || oldThread.scrollHeight - oldThread.scrollTop - oldThread.clientHeight < 32;
  const scroll = oldThread?.scrollTop || 0;
  const focused = document.activeElement,
    activeMessage = focused?.id === 'message';
  const focusedCell = focused?.dataset?.cell,
    focusedColumn = focused?.dataset?.column,
    focusPos = activeMessage ? focused.selectionStart : null;
  if ($('#message')) draft = $('#message').value;
  const v = state();
  $('#subtitle').textContent = demo()
    ? 'Play Bitbot here, or connect a companion to play over the mesh.'
    : radio.name + ' · ' + route.name;
  $('#connect').innerHTML =
    icon(radio ? 'radio' : 'plug', 17) +
    '<span class="conn-label">' +
    (radio ? 'Device connected' : 'Connect device') +
    '</span>';
  $('#connect').setAttribute('aria-label', radio ? 'Device connected' : 'Connect device');
  $('#connection-state').className = 'connection-state' + (radio ? ' live' : '');
  $('#connection-state').innerHTML =
    '<i></i>' +
    (radio
      ? '<span>On<span class="detail"> the</span> mesh</span>'
      : '<span>Practice<span class="detail"> mode</span></span>');
  $('#foot-state').textContent = radio
    ? 'Connected via ' + radio.kind.toUpperCase()
    : 'Local practice · no radio traffic';
  $('#tabs').innerHTML = [
    ['game', 'game', 'Game board'],
    ['chat', 'chat', 'Chat'],
    ['replay', 'replay', 'Replay'],
  ]
    .map(
      ([id, ic, label]) =>
        `<button data-view="${id}" ${view === id ? 'aria-current="page"' : ''}>${icon(ic, 17)} ${label}${id === 'chat' ? ' <span id="chat-unread" class="count" hidden></span>' : ''}</button>`,
    )
    .join('');
  const all = matches();
  const picker =
    all.length > 1
      ? `<label class="match-switcher">Match <select id="switch-match">${[...all]
          .reverse()
          .map(
            (m) =>
              `<option value="${m.uid}" ${m.uid === v.g?.uid ? 'selected' : ''}>${esc(gameName(m))} · ${typeHex(m.id)} · ${esc(who(m.X === self ? m.O : m.X))}</option>`,
          )
          .join('')}</select></label>`
      : '';
  $('#matches').innerHTML = picker;
  $('#workspace').innerHTML =
    view === 'chat' ? chatView(v) : !v.g ? emptyView(v) : view === 'game' ? gameView(v) : replayView(v);
  followReplay();
  if ($('#message')) {
    $('#message').value = draft;
    const t = $('.thread');
    t.scrollTop = atBottom ? t.scrollHeight : scroll;
    if (activeMessage) {
      $('#message').focus({ preventScroll: true });
      $('#message').setSelectionRange(focusPos, focusPos);
    }
  }
  updateReadControls();
  observeMessages();
  if (focusedColumn != null) $('[data-column="' + focusedColumn + '"]')?.focus({ preventScroll: true });
  if (focusedCell != null) $(`[data-cell="${focusedCell}"]`)?.focus({ preventScroll: true });
}
wideScreen.addEventListener('change', render);
document.addEventListener('visibilitychange', observeMessages);
window.addEventListener('focus', observeMessages);
dialog.addEventListener('close', observeMessages);
function setView(next) {
  stopPlayback();
  view = next;
  if (next === 'replay') replayTurn = 0;
  render();
}
const media = matchMedia('(prefers-color-scheme: dark)');
function theme() {
  const effective = prefs.theme === 'auto' ? (media.matches ? 'dark' : 'light') : prefs.theme;
  document.documentElement.dataset.theme = effective;
  $('#theme').innerHTML = icon(prefs.theme === 'auto' ? 'auto' : prefs.theme === 'dark' ? 'moon' : 'sun', 19);
  $('#theme').title = 'Appearance: ' + prefs.theme + ' · Click to change';
  $('#theme').setAttribute('aria-label', $('#theme').title);
}
function applyTheme(value) {
  prefs.theme = value;
  remember();
  theme();
}
media.addEventListener('change', theme);
$('#theme').onclick = () => {
  const effective = document.documentElement.dataset.theme;
  applyTheme(effective === 'dark' ? 'light' : 'dark');
};
function show(title, html, onSubmit, name) {
  activeDialog = name;
  dialog.dataset.screen = name;
  dialog.scrollTop = 0;
  $('#dialog-title').textContent = title;
  body.innerHTML = html + '<p class="error" id="dialog-error" role="alert"></p>';
  $('#dialog-form').onsubmit = (e) => {
    e.preventDefault();
    if (onSubmit) Promise.resolve().then(onSubmit).catch(report);
  };
  if (!dialog.open) dialog.showModal();
}
function closeDialog() {
  if (!connecting) dialog.close();
}
dialog.addEventListener('cancel', (e) => {
  if (connecting) e.preventDefault();
});
dialog.addEventListener('click', (e) => {
  if (
    e.target === dialog &&
    (e.clientX < dialog.getBoundingClientRect().left ||
      e.clientX > dialog.getBoundingClientRect().right ||
      e.clientY < dialog.getBoundingClientRect().top ||
      e.clientY > dialog.getBoundingClientRect().bottom)
  )
    closeDialog();
});
$('#dismiss').onclick = closeDialog;
const opts = (values, selected) =>
  values
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
function settings() {
  show(
    'Settings',
    `<label class="field"><span>Appearance</span><select id="appearance">${opts(
      [
        ['auto', 'Follow system'],
        ['light', 'Light'],
        ['dark', 'Dark'],
      ],
      prefs.theme,
    )}</select></label>
    <label class="field"><span>Outer data type</span><input id="outer" spellcheck="false" value="${typeHex(prefs.outer)}" required pattern="(0[xX])?[0-9a-fA-F]{1,4}"><small class="help">Both players must use the same value. Use 0xFFFF on isolated test channels.</small></label>
    <label class="field"><span>Destination</span><select id="destination">${
      destinations().length
        ? opts(
            destinations().map((r) => [
              routeId(r),
              (r.kind === 'dm' ? 'DM · ' : 'Channel · ') +
                r.name +
                (unreadCount(r) ? ' (' + unreadCount(r) + ' unread)' : ''),
            ]),
            routeId(route),
          )
        : '<option>No configured channels or contacts</option>'
    }</select></label>
    <p id="route-help" class="help"></p>
    <label class="field"><span>Mark chat messages as read</span><select id="read-mode">${opts(
      [
        ['visible', 'When visible in this window'],
        ['manual', 'Manually in each conversation'],
      ],
      prefs.readMode || 'visible',
    )}</select>
    <small class="help">Read status is saved in this browser.</small></label>
    <label class="field"><span>Companion inbox</span><select id="inbox-mode">${opts(
      [
        ['sync', 'Receive automatically'],
        ['hold', 'Leave messages queued on the radio'],
      ],
      prefs.inboxPaused ? 'hold' : 'sync',
    )}</select>
    <small class="help">Fetching removes items from the radio queue. Pausing keeps incoming chat, game turns and ACKs there until another client or a later sync fetches them.</small></label>
    <label class="field"><span>Outgoing game signatures</span><select id="sign-mode">${opts(
      [
        ['off', 'Unsigned'],
        ['sign', 'Sign turns and ACKs on the companion'],
      ],
      prefs.signFrames ? 'sign' : 'off',
    )}</select>
    <small class="help">Uses the connected radio’s Ed25519 identity for channel and DM games.</small></label>
    <div class="actions"><button type="button" class="button" data-cancel>Cancel</button><button class="button primary">Save settings</button></div>`,
    () => {
      const n = parseInt($('#outer').value, 16);
      if (!(n >= 1 && n <= 65535)) throw Error('Use an outer data type from 0x0001 through 0xFFFF.');
      const r = destinations().find((r) => routeId(r) === $('#destination').value);
      const destChanged = r && routeId(r) !== routeId(route);
      prefs.outer = n;
      prefs.readMode = $('#read-mode').value;
      prefs.inboxPaused = $('#inbox-mode').value === 'hold';
      prefs.signFrames = $('#sign-mode').value === 'sign';
      radio?.setInboxSync(!prefs.inboxPaused);
      if (r) prefs.routes[self] = routeId(r);
      applyTheme($('#appearance').value);
      chooseRoute();
      stopPlayback();
      replayTurn = 0;
      if (destChanged) {
        draft = '';
        if ($('#message')) $('#message').value = '';
      }
      dialog.close();
      render();
      notice('Settings saved');
      if (demo()) resumePractice();
    },
    'settings',
  );
  const explain = () =>
    ($('#route-help').textContent = $('#destination').value.startsWith('dm/')
      ? 'Standard DMs use the private conversation. Private games use the Mesh Arcade DM format on both devices.'
      : demo()
        ? 'Practice destinations stay on this device. Connect a companion to use its channels and contacts.'
        : 'Channel games use MCGP binary datagrams. Every member of the channel can receive them.');
  $('#destination').onchange = explain;
  explain();
}
function connectDialog() {
  if (radio) {
    show(
      'Companion device',
      `<p class="dialog-intro"><b>${esc(radio.name)}</b> is connected via ${radio.kind.toUpperCase()}.</p>
      <p class="mono">${esc(radio.key.slice(0, 16))}…</p><p class="help">${radio.channels.length} channels · ${radio.contacts.length} chat contacts</p>
      <div class="actions"><button type="button" class="button" data-settings>Settings</button><button class="button primary">Disconnect</button></div>`,
      async () => {
        const r = radio;
        radio = null;
        self = ME;
        dialog.close();
        useStation();
        await r.close();
        notice('Disconnected. Practice mode is active.');
      },
      'device',
    );
    return;
  }
  const choice = (id, title, desc) =>
    `<button class="choice" type="button" data-link="${id}">${icon(id === 'ble' ? 'bluetooth' : id, 24)}<span><strong>${title}</strong><small>${desc}</small></span>${icon('next', 16)}</button>`;
  show(
    'Connect a companion',
    `<p class="dialog-intro">Choose how your MeshCore companion is connected.</p>
    ${choice('ble', 'Bluetooth LE', 'Pair a nearby BLE companion')}${choice('usb', 'USB serial', 'Choose a connected serial device')}
    ${bridge ? choice('tcp', 'Local TCP', 'Connect to a radio on port 5000') : ''}`,
    null,
    'connect',
  );
}
async function connect(kind, host) {
  if (connecting) return;
  connecting = true;
  $('#dialog-error').textContent = 'Connecting and reading the companion…';
  body.querySelectorAll('button,input').forEach((el) => (el.disabled = true));
  const r = new Radio(
    (reason) => {
      if (radio !== r) return;
      radio = null;
      self = ME;
      dialog.close();
      useStation();
      notice(reason);
    },
    (msg) => receive(r, msg),
  );
  try {
    await r.connect(kind, host);
    radio = r;
    self = r.key;
    useStation();
    dialog.close();
    r.start(!prefs.inboxPaused);
    notice('Connected to ' + r.name);
  } catch (e) {
    if (!r.closed) await r.close();
    $('#dialog-error').textContent = e.message;
  } finally {
    connecting = false;
    body.querySelectorAll('button,input').forEach((el) => (el.disabled = false));
  }
}
function tcpDialog() {
  show(
    'Connect over TCP',
    `<label class="field"><span>Companion IP address</span><input id="tcp-host" value="127.0.0.1" required><small class="help">Use the companion’s private network address or localhost. Port 5000 is used automatically.</small></label>
    <div class="actions"><button type="button" class="button" data-back>Back</button><button class="button primary">Connect</button></div>`,
    () => connect('tcp', $('#tcp-host').value.trim()),
    'tcp',
  );
}
function saveCustomGames(games) {
  save(
    'modules',
    games.filter((g) => g.custom).map((g) => g.source),
  );
}
function addGame() {
  show(
    'Add game',
    addGameView(),
    async () => {
      const input = $('#module-file'),
        file = input.files[0];
      if (!file || !/\.m?js$/i.test(file.name) || file.size > 65536)
        throw Error('Choose a .js or .mjs file up to 64 KB.');
      if (catalogue().filter((g) => g.custom).length >= 12)
        throw Error('Uninstall a custom game before adding another.');
      const submit = $('#dialog-body .primary');
      if (submit.disabled) return;
      submit.disabled = true;
      let game;
      try {
        game = await importGame(await file.text());
      } finally {
        submit.disabled = false;
      }
      if (!dialog.open || input !== $('#module-file') || file !== input.files[0]) return;
      register(game);
      try {
        saveCustomGames(catalogue());
      } catch (error) {
        unregister(game.id);
        throw error;
      }
      if (restoreCustomMatches(db.games, game))
        notice('Some custom matches could not be replayed. Their moves are still saved.');
      details(game.id, false);
      render();
      if (demo()) resumePractice();
    },
    'add',
  );
}
function exportGame(game) {
  const link = document.createElement('a');
  link.download = game.key + '.js';
  link.href = URL.createObjectURL(new Blob([game.source], { type: 'text/javascript' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function removeGame(game) {
  show(
    'Uninstall ' + game.name + '?',
    `<p class="dialog-intro">Matches stay in this browser. Reinstall the same .js file to see them again.</p>
    <div class="actions"><button type="button" class="button" data-library>Cancel</button><button class="button primary">Uninstall</button></div>`,
    () => {
      saveCustomGames(catalogue().filter((g) => g !== game));
      unregister(game.id);
      prefs.disabledGames = (prefs.disabledGames ?? []).filter((id) => id !== game.id);
      remember();
      stopPlayback();
      replayTurn = 0;
      render();
      showLibrary();
      if (demo()) resumePractice();
    },
    'remove',
  );
}
function showLibrary() {
  show('Game manager', library(prefs.disabledGames, demo()), null, 'library');
}
let previousOpponent;
function details(id, fromPicker) {
  previousOpponent = fromPicker ? $('#opponent')?.value : null;
  show(getGame(id).name, gameDetails(id, prefs.disabledGames, demo(), fromPicker), null, 'details');
}
function newGame(preferred, opponent) {
  const games = enabledGames(prefs.disabledGames);
  if (!games.length) return showLibrary();
  const wanted = preferred ?? (current() && gameId(current()));
  const selectedGame = games.find((game) => game.id === wanted) ?? games[0];
  if (route.kind === 'none') {
    notice('Configure a channel or chat contact on your companion first.');
    return;
  }
  if (route.kind === 'dm' && route.key.length !== 64) {
    notice('Add this peer to your radio contacts and reconnect to start a game.');
    return;
  }
  const dm = route.kind === 'dm',
    options = dm
      ? [[route.key, route.name]]
      : contacts().map((c) => [c.key, c.name + ' · ' + c.key.slice(0, 8)]);
  if (!dm && !demo()) options.unshift(['open', 'Open invitation · opponent starts']);
  show(
    'New game',
    gamePicker(games, selectedGame, demo()) +
      (demo()
        ? ''
        : `
    <label class="field rival-select"><span>Opponent in ${esc(route.name)}</span><select id="opponent">${opts(options, opponent ?? options[0]?.[0])}</select></label>
    <p class="help">${dm ? 'DM games require Mesh Arcade at both ends.' : 'You start when you invite a contact. With an open invitation, the volunteer starts.'}</p>`) +
      `
    <div class="actions"><button type="button" class="button" data-cancel>Cancel</button><button class="button primary">${icon('game', 16)} Start game</button></div>`,
    async () => {
      if (busy) return;
      const game = games.find((g) => g.key === $('input[name="game"]:checked').value).id;
      const scope = scopeOf(route),
        id = freshId(db.games, scope, self, game);
      const to = demo() ? BOT : $('#opponent').value === 'open' ? null : $('#opponent').value;
      if (to && !uniqueKey(prefix(to)))
        throw Error('The contact prefix is ambiguous. Choose a different opponent.');
      busy = true;
      try {
        const f = await prepareFrame(action(id, self, to, 0, null, game));
        if (scope !== scopeOf(route) || !dialog.open || activeDialog !== 'new') return;
        const event = accept(db.games, scope, f, self, to, self, true);
        if (!event) throw Error('Unable to open this match. Check the contact or retained match limit.');
        const g = event.g;
        stopPlayback();
        setSelected(g);
        view = 'game';
        persist();
        dialog.close();
        render();
        await transmit(g, f);
      } finally {
        busy = false;
        render();
        if (demo()) resumePractice();
      }
    },
    'new',
  );
  updatePicker(selectedGame);
  $('input[name="game"]:checked')?.focus({ preventScroll: true });
}
function uniqueKey(hint) {
  if (!hint) return null;
  const keys = new Set([
    self,
    ...contacts().map((c) => c.key),
    ...db.games.flatMap((g) => [g.X, g.O]).filter(Boolean),
  ]);
  const hits = [...keys].filter((k) => k.startsWith(hint));
  return hits.length === 1 ? hits[0] : null;
}
function routeFor(g) {
  return destinations().find((r) => g.scope === scopeOf(r, Number(g.scope.split('/').at(-1))));
}
async function prepareFrame(f, sign = prefs.signFrames) {
  const device = radio;
  if (!device || !sign) return f;
  const signed = await device.signFrame(f);
  if (device !== radio) throw Error('The companion disconnected during signing.');
  return signed;
}
async function transmit(g, f) {
  if (demo()) {
    if (!f.ack && f.to) {
      const a = { ...action(g.id, BOT, self, f.turn, null, f.game), ack: true, attempt: f.attempt };
      accept(db.games, g.scope, a, BOT, self, self);
      persist();
      render();
    }
    return;
  }
  const r = routeFor(g);
  if (!radio || !r) throw Error('Reconnect the same companion and destination to transmit this turn.');
  await radio.sendGame(r, Number(g.scope.split('/').at(-1)), encode(f));
}
async function play(cell) {
  const v = state();
  if (!canPlay(v)) return;
  const g = v.g,
    n = g.frames.length,
    to = g.X === self ? g.O : g.O === self ? g.X : g.O;
  busy = true;
  try {
    if (!legalTransition(gameFor(g), position(g), cell, n)) throw Error('Invalid game move.');
    const f = await prepareFrame(action(g.id, self, to, n, cell, gameId(g)));
    if (g !== current()) return;
    const event = accept(db.games, g.scope, f, self, to, self, true);
    if (!event) return;
    persist();
    render();
    await transmit(g, f);
  } finally {
    busy = false;
    render();
    if (demo()) resumePractice();
  }
}
function resumePractice() {
  clearTimeout(botTimer);
  if (!demo()) return;
  const g = current();
  if (!g || g.O !== BOT || g.frames.length % 2 !== 0 || position(g).result || g.conflict != null) return;
  botTimer = setTimeout(() => {
    if (!demo() || g !== current()) return;
    try {
      const game = gameFor(g),
        state = position(g);
      const move = game.botMove?.(state) ?? game.legalMoves(state)[0];
      const f = action(g.id, BOT, self, g.frames.length, move, gameId(g));
      if (accept(db.games, g.scope, f, BOT, self, self)) {
        persist();
        render();
      }
    } catch (e) {
      report(e);
    }
  }, 550);
}
async function retry() {
  const g = current(),
    p = g?.pending;
  if (!p || busy || p.attempt >= 3) return;
  const original = g.frames[p.turn];
  busy = true;
  try {
    const f = await prepareFrame({ ...original, attempt: p.attempt + 1 }, Boolean(original.signature));
    if (g !== current() || g.pending !== p) return;
    p.attempt = f.attempt;
    p.at = Date.now();
    persist();
    render();
    await transmit(g, f);
    notice('Retried turn ' + p.turn);
  } finally {
    busy = false;
    render();
  }
}
function addText(r, author, text, mine, at = Date.now()) {
  db.messages.push({
    id: localRecordId(),
    unread: !mine,
    kind: 'text',
    route: routeId(r),
    author,
    text,
    mine,
    at,
  });
  if (db.messages.length > 1000) db.messages.splice(0, db.messages.length - 1000);
  persist();
}
async function sendChat() {
  const input = $('#message'),
    text = input.value.trim();
  if (!text || busy || route.kind === 'none') return;
  const r = route,
    station = self;
  if (demo() && new TextEncoder().encode(text).length > 160)
    throw Error('Practice messages are limited to 160 UTF-8 bytes.');
  busy = true;
  try {
    if (!demo()) await radio.sendText(r, text);
    if (self !== station) return;
    addText(r, 'You', text, true);
    draft = '';
    if ($('#message')) $('#message').value = '';
    if (demo()) addText(r, 'Bitbot', 'Received your practice message.', false);
  } finally {
    busy = false;
    render();
  }
}
async function receive(r, msg) {
  if (r !== radio) return;
  let dest,
    payload,
    outer = msg.outer;
  if (msg.kind === 'dm') {
    const key = uniqueKey(msg.peer);
    if (!key) {
      // Preserve an unresolved DM in its own conversation until the contact is available.
      if (msg.text.startsWith('~MCGP0/')) return;
      db.unresolved ||= {};
      db.unresolved[msg.peer] = true;
      addText({ kind: 'dm', key: msg.peer }, msg.peer.toUpperCase(), msg.text, false, msg.at);
      render();
      return;
    }
    dest = { kind: 'dm', key, name: who(key) };
    const m = msg.type === 0 && msg.text.match(/^~MCGP0\/([a-f0-9]{4})\/([A-Za-z0-9+/]+={0,2})$/i);
    if (m) {
      outer = parseInt(m[1], 16);
      try {
        payload = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
      } catch {
        return;
      }
    }
  } else {
    const ch = r.channels.find((c) => c.slot === msg.slot);
    if (!ch) return;
    dest = { ...ch, kind: 'channel' };
    payload = msg.data;
  }
  if (payload) {
    if (outer !== prefs.outer) return;
    let f;
    try {
      f = decode(payload);
    } catch {
      return;
    }
    if (!supportedGame(f.game)) {
      if (!f.turn && !f.ack) notice('Unknown game ' + typeHex(f.game) + '. Check your game library.');
      return;
    }
    const sender = uniqueKey(f.sender),
      recipient = uniqueKey(f.to);
    if (
      !sender ||
      (f.to && !recipient) ||
      (dest.kind === 'dm' && (sender !== dest.key || recipient !== self))
    )
      return;
    if (f.signature && !(await verify(f, sender))) return;
    if (r !== radio || outer !== prefs.outer) return;
    if (!acceptsInvitation(db.games, scopeOf(dest, outer), f, sender, prefs.disabledGames)) return;
    let event;
    try {
      event = accept(db.games, scopeOf(dest, outer), f, sender, recipient, self);
    } catch (error) {
      report(error);
      return;
    }
    if (!event) return;
    if (!selected && routeId(dest) === routeId(route)) setSelected(event.g);
    persist();
    render();
    if (event.conflict)
      notice('Turn conflict in match ' + typeHex(f.id) + '. The first accepted move was kept.');
    if (event.ack) {
      const ackId = event.g.uid + '/' + event.ackKey;
      if (acksInFlight.has(ackId)) return;
      acksInFlight.add(ackId);
      try {
        const ack = await prepareFrame(event.ack);
        if (r !== radio) return;
        await r.sendGame(dest, outer, encode(ack));
        if (r === radio) {
          event.g.answered[event.ackKey] = true;
          persist();
        }
      } catch (e) {
        report(e);
      } finally {
        acksInFlight.delete(ackId);
      }
    }
    if (f.turn === 0 && !f.ack && f.attempt === 0 && (!f.to || recipient === self) && sender !== self) {
      const message = gameName(event.g) + ' invitation in ' + dest.name + '. ';
      if (routeId(dest) !== routeId(route)) notice(message + 'Select it in Settings.');
      else if (current() !== event.g) notice(message + 'Choose match ' + typeHex(f.id) + ' to view it.');
    }
  } else {
    let author = dest.name,
      text = msg.text;
    if (dest.kind === 'channel') {
      const i = text.indexOf(': ');
      if (i >= 0) {
        author = text.slice(0, i);
        text = text.slice(i + 2);
      }
    }
    addText(dest, author, text, false, msg.at || Date.now());
    render();
  }
}
function step(n) {
  stopPlayback();
  replayTurn = Math.max(0, Math.min(current().frames.length - 1, n));
  render();
}
function togglePlayback() {
  if (playback) {
    stopPlayback();
    render();
    return;
  }
  if (replayTurn >= current().frames.length - 1) replayTurn = 0;
  playback = setInterval(() => {
    replayTurn++;
    if (replayTurn >= current().frames.length - 1) stopPlayback();
    render();
  }, 950);
  render();
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const d = btn.dataset;
  (async () => {
    if ('view' in d) setView(d.view);
    else if ('markRead' in d) markConversationRead();
    else if ('column' in d) await play(Number(d.column));
    else if ('cell' in d) await play(Number(d.cell));
    else if ('match' in d) {
      setSelected(db.games.find((g) => g.uid === d.match));
      persist();
      setView('game');
      if (demo()) resumePractice();
    } else if ('link' in d) {
      if (d.link === 'tcp') tcpDialog();
      else await connect(d.link);
    } else if ('settings' in d) settings();
    else if ('new' in d) newGame();
    else if ('library' in d) showLibrary();
    else if ('addGame' in d) addGame();
    else if ('export' in d) exportGame(getGame(Number(d.export)));
    else if ('remove' in d) removeGame(getGame(Number(d.remove)));
    else if ('start' in d || 'return' in d)
      newGame(Number(d.start ?? d.return), d.return ? previousOpponent : undefined);
    else if ('details' in d || 'instructions' in d)
      details(Number(d.details ?? d.instructions), 'instructions' in d);
    else if ('retry' in d) await retry();
    else if ('cancel' in d) closeDialog();
    else if ('back' in d) connectDialog();
    else if ('playback' in d) togglePlayback();
    else if ('step' in d) step(replayTurn + Number(d.step));
    else if ('jump' in d) step(Number(d.jump));
  })().catch(report);
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'composer') {
    e.preventDefault();
    sendChat().catch(report);
  }
});
document.addEventListener('change', (e) => {
  if (e.target.name === 'game') updatePicker(catalogue().find((g) => g.key === e.target.value));
  if (e.target.dataset.enabled) {
    const id = Number(e.target.dataset.enabled);
    const disabled = new Set(prefs.disabledGames);
    if (e.target.checked) disabled.delete(id);
    else disabled.add(id);
    prefs.disabledGames = [...disabled];
    remember();
    const top = dialog.scrollTop;
    showLibrary();
    dialog.scrollTop = top;
    $('[data-enabled="' + id + '"]').focus({ preventScroll: true });
  }
  if (e.target.id === 'switch-match') {
    setSelected(db.games.find((g) => g.uid === e.target.value));
    persist();
    stopPlayback();
    replayTurn = 0;
    render();
    if (demo()) resumePractice();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'scrub') return;
  // Keep the live range element mounted so pointer dragging retains capture.
  stopPlayback();
  replayTurn = Number(e.target.value);
  const template = document.createElement('template');
  template.innerHTML = replayView(state());
  for (const selector of [
    '.arena',
    '.timeline',
    '.replay-note',
    '.replay-controls .mono',
    '[data-playback]',
    '[data-step="-1"]',
    '[data-step="1"]',
  ]) {
    $(selector).replaceWith(template.content.querySelector(selector));
  }
  followReplay();
});
$('#how').onclick = () =>
  show(
    'How mesh play works',
    `
  <div class="guide">
  <section><h3>Start with a companion</h3>
    <p>Connect your MeshCore radio, then choose a shared channel or a contact in Settings. Save each other as contacts so the app can identify both players. Practice against Bitbot stays on this device.</p></section>
  <section><h3>Send a move over the mesh</h3>
    <p>The <a href="https://github.com/OllieJC/meshcore-game-protocol" target="_blank" rel="noopener noreferrer">MeshCore Game Protocol</a> pairs a game ID with a match number. Each move adds just one byte for a square or column. Both devices rebuild the board from those moves and acknowledge each turn.</p>
    <dl>${catalogue()
      .map(
        (game) =>
          '<dt>' +
          esc(game.name) +
          (experimental(game.id) ? ' · experimental' : '') +
          '</dt><dd>' +
          typeHex(game.id) +
          '</dd>',
      )
      .join('')}</dl>
    <p>Both players need the same outer data type (default 0xFFFF). Experimental games need matching rules on both devices. Direct games use an Arcade-specific text format inside DMs.</p></section>
  <section><h3>Follow the match</h3>
    <p>Play on the board or in the latest Chat snapshot. Open Replay to step through the moves. Your history stays in this browser.</p></section>
    <a href="https://github.com/OllieJC/meshcore-game-arcade" target="_blank" rel="noopener noreferrer">Read the Arcade guide on GitHub ↗</a>
  </div>`,
    closeDialog,
    'guide',
  );
$('#logo').innerHTML = pixel('pad', 32);
$('#settings').innerHTML = icon('settings', 19);
$('#settings').onclick = settings;
$('#new-game').innerHTML = icon('plus', 17) + ' New game';
$('#new-game').onclick = () => newGame();
$('#games').innerHTML = icon('library', 17) + '<span>Games</span>';
$('#games').onclick = showLibrary;
$('#dismiss').innerHTML = icon('close');
$('#connect').onclick = connectDialog;
theme();
for (const source of load('modules', [])) {
  try {
    register(await importGame(source));
  } catch (error) {
    notice('Could not restore a game. ' + error.message);
  }
}
useStation();
if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
  fetch('/api/capabilities')
    .then((r) => r.json())
    .then((x) => {
      bridge = x.tcp === true;
      if (dialog.open && activeDialog === 'connect' && !connecting) connectDialog();
    })
    .catch(() => {});
