# Reversi

Mesh Arcade uses MCGP wire version 0 and experimental game ID `0xFF08` for Reversi revision 1. Agree on the rules with the other player before starting. The outer data type remains independent of the game ID.

![Reversi with legal moves, player scores and table chat](reversi.png)

## Setup

Two players share an 8×8 board. Columns A–H run left to right and rows 1–8 run top to bottom. Black (X) starts on E4 and D5. White (O) starts on D4 and E5. Black plays first.

TURN 0 and standalone ACKs have empty bodies. A directed setup comes from Black, who waits for White's ACK 0. An open setup comes from White and receives no ACK. A volunteer plays a legal TURN 1 as Black. White selects a volunteer with ACK 1 or a legal TURN 2 addressed to that player. Other volunteers and spectators follow that selection. An illegal first move cannot claim the seat.

## Actions

Every move after setup is addressed to the other player. The body is exactly one byte.

| Byte | Action |
| --- | --- |
| `00`–`3F` | Place a disc at `8 × (row − 1) + column`, with A = 0 and H = 7 |
| `40`–`FE` | Invalid |
| `FF` | Pass, legal only if the player has no placement and the opponent has at least one |

A placement must be empty and bracket one or more opposing discs against a friendly disc in a straight line. Check all eight directions independently and flip every bracketed disc. The board and scores are derived locally. The gold ring identifies the latest placement. For example, D3 is `13` in hex. It flips D4 and leaves Black ahead 4–1.

Odd turns belong to Black and even turns to White. A forced pass consumes a numbered turn, preserves the board, and is subject to the same acknowledgement, signature and retry rules as a placement. A player with a legal square cannot pass. At most 60 placements and 59 intervening passes are possible.

## Result and delivery

Stop as soon as neither player can place a disc, including when squares remain empty. The higher count wins. Equal counts draw. The receiver acknowledges the last move. The app keeps the complete sequence for chat snapshots, replay and verification.

[Rules and rendering](../src/games/reversi.js) · [Tests including a complete match with four passes](../test/reversi.test.mjs) · [MCGP wire format](https://github.com/OllieJC/meshcore-game-protocol/blob/main/protocol/README.md)
