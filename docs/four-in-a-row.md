# Four in a Row

Mesh Arcade rules revision 1 uses MCGP wire version 0 and experimental game ID `0xFF04`. It is a private test allocation from the [MCGP register](https://github.com/OllieJC/meshcore-game-protocol/blob/main/GAME_REGISTER.md). Peers should agree on this revision before playing. The group outer type defaults to `0xFFFF` for development.

## Opening a game

The opener chooses a fresh nonzero 16-bit match number. Use the same channel, game ID, match number and participant prefixes for the entire game. Multi-byte integers use little-endian order.

- **Directed game** — The first player (mint) sends an empty addressed TURN 0 to the second player (amber). Amber answers with ACK 0. Mint waits for this before moving.
- **Open game** — Amber sends an empty TURN 0 with no recipient on attempt zero. No acknowledgement is due. A volunteer makes an addressed TURN 1 as mint. Amber selects the first valid volunteer with an addressed ACK 1 or TURN 2. A second disc in the same column is legal. Observers and competing volunteers follow the opener's selection.
- **Spectators** — All board information is public on the channel. A spectator who sees the setup and each move can reconstruct the board and sends no acknowledgements.

## Moves

Start with seven columns A–G and six empty rows. Row 1 is at the bottom. Mint plays odd turns and amber plays even turns. In the implementation these roles are X and O respectively.

| Frame | Body length | Meaning |
| --- | --- | --- |
| TURN 0 | 0 bytes | Empty board |
| TURN 1–42 | 1 byte | Unsigned column number, `00` for A through `06` for G |
| ACK | 0 bytes | Accept the indicated turn and attempt |

After setup each action is addressed to the other player. Drop the disc into the lowest vacant row of the selected column. Reject a wrong actor or recipient, a full column, an invalid body, a gap in the sequence or a move after completion. The first run of at least four matching discs horizontally, vertically or diagonally wins. Check for a win before declaring a draw on turn 42.

## Delivery and recovery

The receiving player sends an addressed ACK for each accepted attempt, including the final move. The next legal reply can also confirm a move. A standalone ACK may include the standard CRC-32 of the accepted body. A reply TURN acknowledging a preceding move may include its body digest. The joining move can acknowledge the empty open setup, while a directed first move follows the separate ACK 0.

Use the [MCGP retry and signature rules](https://github.com/OllieJC/meshcore-game-protocol/blob/main/protocol/README.md). Signed frames use the companion's Ed25519 identity and include the attempt in the signed bytes. Both players must be identifiable by unique known key prefixes. Unsigned frames provide no proof of authorship. Signing is optional, including for ACKs.

Save accepted moves, roles, pending delivery and answered attempts before relying on them after a reload. Duplicate attempts never add discs. An unconfirmed sender may retry with attempts 1–3. A conflicting action for an accepted move pauses play. Keep the original move. There is no board transfer or automatic gap recovery. If a retry cannot restore a shared history, start a fresh match. Completed boards remain available for replay.

## Example

For match 1, the sender prefixes are `11111111` (mint) and `22222222` (amber). Below are the complete unsigned MCGP bytes without the MeshCore envelope.

| Operation | Hex frame |
| --- | --- |
| Directed setup | `0400111111112222222204ff01000000` |
| Setup ACK with CRC | `1c00222222221111111104ff0100000000000000` |
| Drop in D | `0400111111112222222204ff0100010003` |
| Retry the same drop | `0500111111112222222204ff0100010003` |
| ACK for the original drop | `1c00222222221111111104ff0100010037be0b4b` |
| Invalid column 7 | `0400111111112222222204ff0100010007` |

The [machine-readable fixture](../test/four-vectors.json) continues with D, B, D, C, E and A, giving mint A1 through D1. Run `node --test test/four.test.mjs` to replay it against the [match logic](../src/protocol.js) and [board rules](../src/four.js).
