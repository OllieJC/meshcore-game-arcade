# Writing a game module

Mesh Arcade hosts two-player, alternating-turn games. It handles contact identity, radio traffic, signing, ACKs, retries, persistence, chat and replay. Each game supplies its own rules, presentation and practice opponent.

## Try an import

1. Open the hosted app or run `npm ci` and `npm start`.
2. In **Games → Add game**, download [Take Away](../src/games/take-away.js). Select the file and choose **Install game**.
3. Start a practice round. Choose a move, switch to Chat, then step back in Replay.
4. Open **Games → Details** to inspect the code, export it or uninstall. A removed game's matches are hidden until the same file is reinstalled.
5. To create a variant, change the name and experimental ID, then edit the example's rules. Test it with Bitbot before sharing the file with another player.

## Imported game API

Export one default object from a self-contained `.js` or `.mjs` file. Use synchronous, deterministic functions. All data crossing the boundary must be JSON serializable. Do not use time, randomness or global mutable state. Each position is evaluated in a fresh JavaScript context.

| Property | Meaning |
| --- | --- |
| `id` | Integer in the [experimental range](https://github.com/OllieJC/meshcore-game-protocol/blob/main/GAME_REGISTER.md) `0xFF00`–`0xFFFE`. Duplicate IDs are rejected. |
| `name`, `description`, `version` | Strings up to 32, 100 and 16 characters respectively |
| `instructions` | One to six short steps, up to 240 characters each |
| `maxTurns` | Integer from 1 to 120 including passes. A match must end by this turn. |

| Method | Return value |
| --- | --- |
| `createState()` | Initial object with `next: 'X'`. This must be a playable state. |
| `legalMoves(state)` | An array of distinct unsigned byte values, one per legal action |
| `applyMove(state, move)` | New state with `next` switched between `'X'` and `'O'` |
| `getResult(state)` | `null` during play, then `'X'`, `'O'` or `'Draw'` |
| `render(state)` | A grid description with `columns`, `cells` and `prompt` |
| `describeMove(move)` | Optional short move label. Defaults to its numeric value. |
| `botMove(state)` | Optional legal move for practice. Defaults to the first legal move. |

A grid can have 1–10 columns and up to 100 cells in complete rows. Each cell has a text `label` of at most 18 characters, an optional `side` of `'X'` or `'O'` and an optional numeric `move`. Every legal move needs at least one cell. Omit the move to make a cell read-only. Set `prompt` to the current instruction or final result, up to 120 characters. The host renders the grid and only activates moves on a live, playable board. Historical snapshots always remain read-only.

```js
render(state) {
  return {
    columns: 2,
    cells: this.legalMoves(state).map(move => ({
      label: 'Take ' + move, move, side: state.next
    })),
    prompt: 'Choose an amount.'
  };
}
```

The snippet assumes exactly two moves. See the [complete example](../src/games/take-away.js) for handling unavailable choices and terminal states.

## Runtime and storage

The browser loads QuickJS via WebAssembly only for imported games. The host provides a previous state and a numeric move. It accepts validated data and escapes text before rendering. No browser objects, network functions, module loader, filesystem access, radio APIs or signing keys are exposed to the guest. An interrupt handler checks a 60 ms execution budget per evaluation. The VM also limits its heap to 3 MiB and stack to 128 KiB. Responses are capped at 16,384 characters. Treat these as resource limits and only install files you trust.

This browser profile stores up to 12 custom files of up to 64 KiB each. A local fingerprint links saved history to the source file. It is not a signature or a network version negotiation. Editing even whitespace creates a different revision. Export your file before removing it. Use a fresh ID for incompatible rule changes.

## Radio compatibility

Use the same file on both devices. An invitation uses an empty TURN 0. The addressed player acknowledges directed invitations. An open invitation is offered by O, and a volunteer takes X with a legal addressed first move. The host validates pairing and sequential turns. Each move is one byte and standalone ACKs have no body. A peer needs the module installed and enabled to accept a new invitation. Disabling a module leaves ongoing matches and replays available.

## Contributing a bundled game

Bundled modules run as trusted application code. Use [Tic-tac-toe](../src/games/tic-tac-toe.js), [Four in a Row](../src/games/four-in-a-row.js) or [Reversi](../src/games/reversi.js) as a template. Add the module to the import list and registration loop in [game-registry.js](../src/game-registry.js). The picker, game manager and protocol will all use that entry.

Bundled games own their HTML and SVG renderers. State includes `next` and `result`. Provide `encodeMove` and `decodeMove` for the frame's hex body, or reuse `byteCodec` from [kit.js](../src/games/kit.js). A decoder returns `null` on invalid input. Provide `render(state, {turn, interactive, decor})`, `cover()`, `piece(side)`, `prompt(state)`, `summary(state)` and `describeMove(move, previousState)`. Use `data-cell` on controls for playable moves. Keep state immutable so earlier turns remain accurate. Add a test covering setup, invalid actions, a complete game and replay.

Run `npm test` and `npm run build` before submitting a game.
