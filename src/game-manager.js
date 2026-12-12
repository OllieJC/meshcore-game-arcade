import { catalogue, experimental, gameId, availableMatch, getGame } from './game-registry.js';
import { esc, icon, pixel } from './icons.js';
import { typeHex } from './views.js';

export function enabledGames(disabled = []) {
  return catalogue().filter((game) => !disabled.includes(game.id));
}
export function acceptsInvitation(games, scope, frame, sender, disabled = []) {
  if (frame.turn || frame.ack || !disabled.includes(frame.game)) return true;
  // Retries of an existing setup still need an ACK when new games are switched off.
  return games.some(
    (g) =>
      g.scope === scope &&
      g.id === frame.id &&
      gameId(g) === frame.game &&
      availableMatch(g) &&
      (g.X === sender || g.O === sender),
  );
}
const artwork = (game) => `<span class="game-cover ${game.palette}">${game.cover()}</span>`;
const label = (game) =>
  `${game.custom ? 'Custom' : experimental(game.id) ? 'Experimental' : 'Registered'} · ${typeHex(game.id)}`;

export function gamePicker(games, selected, practice) {
  const card = (
    game,
  ) => `<label class="game-option"><input type="radio" name="game" value="${game.key}" ${game === selected ? 'checked' : ''}>
    ${artwork(game)}<span class="choice-check">✓</span>
    <span class="game-copy"><strong>${esc(game.name)}</strong><small>${esc(game.description)}</small></span></label>`;
  return `<fieldset class="game-picker"><legend>Choose a game</legend><div>${games.map(card).join('')}</div></fieldset>
    <div class="picker-links"><button type="button" class="textaction" data-instructions="${selected.id}">How to play</button>
    <button type="button" class="textaction" data-library>Manage games ${icon('arrow', 14)}</button></div>
    ${practice ? `<div class="practice-rival"><span class="avatar O">${pixel('bot', 25)}</span><div><small>Practice opponent</small><strong>Bitbot</strong></div></div>` : '<p id="experiment-info" class="help"></p>'}`;
}
export function updatePicker(game) {
  const tip = document.querySelector('#experiment-info');
  if (tip) {
    tip.hidden = !experimental(game.id);
    tip.textContent = `Experimental game ${typeHex(game.id)}. Both players need a client that supports these ${game.name} rules.`;
  }
  document.querySelector('[data-instructions]').dataset.instructions = game.id;
}

export function library(disabled, practice) {
  const games = catalogue();
  const enabled = enabledGames(disabled);
  const card = (game) => {
    const on = enabled.includes(game);
    return `<article class="library-card ${on ? '' : 'disabled'}">
      <button class="cover-button" type="button" data-details="${game.id}" aria-label="About ${esc(game.name)}">${artwork(game)}</button>
      <div class="library-copy"><div class="micro">${label(game)}</div>
      <h3>${esc(game.name)}</h3><p>${esc(game.description)}</p>
      <div class="library-meta"><span>v${esc(game.version)}</span><label class="toggle"><input type="checkbox" role="switch" data-enabled="${game.id}" ${on ? 'checked' : ''} aria-label="Enable ${esc(game.name)}"><span>${on ? 'Enabled' : 'Disabled'}</span></label></div>
      <div class="library-actions"><button type="button" class="button" data-details="${game.id}">Details</button>
      <button type="button" class="button primary" data-start="${game.id}" ${on ? '' : 'disabled'}>${icon('play', 14)}${practice ? 'Practice' : 'Play'}</button></div></div></article>`;
  };
  return `<div class="library"><div class="library-head"><span class="micro">${enabled.length} of ${games.length} enabled</span><button type="button" class="button" data-add-game>${icon('plus', 15)} Add game</button></div>
  <div class="library-grid">${games.map(card).join('')}</div>
  <p class="help">Turning a game off hides it from New game and stops new invitations. You can still finish or replay saved matches.</p>
  <div class="library-footer"><a class="textaction" href="https://github.com/OllieJC/meshcore-game-arcade/blob/main/docs/game-api.md" target="_blank" rel="noopener noreferrer">Build a game module ↗</a>
    <button type="button" class="button" data-cancel>Done</button></div></div>`;
}
export function gameDetails(id, disabled, practice, fromPicker) {
  const game = getGame(id);
  const on = !disabled?.includes(id);
  return `<div class="game-details">
    ${artwork(game)}
    <div class="library-meta"><span class="micro">${label(game)}</span><span>v${esc(game.version)}</span></div>
    <h3>How to play</h3>
    <ol>${game.instructions.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
    <p class="help">2 players · Bitbot practice · Mesh play · Replay</p>
    ${game.custom ? `<div class="library-meta"><button type="button" class="textaction" data-export="${id}">Export .js</button><button type="button" class="textaction" data-remove="${id}">Uninstall</button></div><details><summary>View module source</summary><pre>${esc(game.source)}</pre></details>` : `<a class="textaction" href="https://github.com/OllieJC/meshcore-game-arcade/blob/main/src/games/${game.file}" target="_blank" rel="noopener noreferrer">View module source ↗</a>`}
    <div class="actions"><button type="button" class="button" ${fromPicker ? 'data-return="' + id + '"' : 'data-library'}>${icon('prev', 16)}${fromPicker ? 'New game' : 'All games'}</button>
    ${on && !fromPicker ? `<button type="button" class="button primary" data-start="${id}">${icon('play', 15)} ${practice ? 'Practice' : 'Play'}</button>` : ''}</div></div>`;
}

export function addGameView() {
  return `<div class="guide"><section><h3>Import a JavaScript game</h3>
    <p>Choose a single .js file up to 64 KB. Custom rules run in an isolated QuickJS runtime. Only install games from authors you trust.</p>
    <p>For mesh play, both players need the same file and experimental ID.</p></section>
    <label class="field"><span>Game module</span><input type="file" id="module-file" accept=".js,.mjs" required></label>
    <a download="take-away.js" href="${new URL('./games/take-away.js', import.meta.url).href}">Download example · Take Away ↓</a></div>
    <div class="actions"><button type="button" class="button" data-library>Back</button><button class="button primary">Install game</button></div>`;
}
