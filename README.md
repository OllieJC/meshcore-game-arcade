# Mesh Arcade · Alpha

Play **Tic-tac-toe** and **Four in a Row** over MeshCore, send ordinary messages, or practice against Bitbot. Each browser keeps its own board and history. The radios carry compact moves and acknowledgements using the [MeshCore Game Protocol](https://github.com/OllieJC/meshcore-game-protocol) (MCGP v0.0.1 alpha, wire version 0).

![Four in a Row with a winning line, table chat, players and move log](docs/game-room.png)

## Play locally

With Node.js 20 or later, run the following command from the repository root. The local app needs no package installation.

```sh
node server.mjs
```

Open [Mesh Arcade on localhost](http://127.0.0.1:4173). On macOS you can also double-click **Start Mesh Arcade.command**. Keep the terminal open while playing. Set `PORT` to change the web port.

The first visit opens a practice position. Finish the game or select **New game** to choose either board. **Game board** shows the current state. **Chat** lets you play in the latest snapshot of the selected match and scroll back through earlier turns. **Replay** lets you play, pause or scrub through the moves. At 1,180 CSS pixels or wider, chat also stays open alongside the board and replay.

## Connect to another player

1. Save each other as chat contacts on the radios so both apps can resolve the full public keys.
2. Choose **Connect device**. Select the companion's BLE service using Web Bluetooth or its USB serial port using Web Serial. A compatible browser and HTTPS or localhost are required. The local server also offers **Local TCP** for a companion at localhost or a private IPv4 address on port 5000. The bridge listens only on loopback.
3. In **Settings**, select the same channel and outer data type, or choose your opponent as a direct message contact. The default `0xFFFF` is for isolated development. It identifies the application payload and is independent of the game ID. Settings also controls light, dark and system appearance.
4. Choose **New game** and invite a contact to take the second turn. On a channel, an open invitation lets a volunteer play first. Use the match selector to switch between games, including different games with the same match number.
5. Both players can send ordinary MeshCore text in **Chat**. **Retry turn** resends an unconfirmed action up to three times. A legal reply move can also confirm the previous move.

### What goes over the radio

| Game | Game ID | Move body |
| --- | --- | --- |
| [Tic-tac-toe](https://github.com/OllieJC/meshcore-game-protocol/blob/main/games/tic-tac-toe/README.md) | `0x0010` registered | One byte, cell 0–8 in row order |
| [Four in a Row](docs/four-in-a-row.md) | `0xFF04` experimental | One byte, column 0–6 from the left |

The [wire protocol](https://github.com/OllieJC/meshcore-game-protocol/blob/dcce749db9cac4eeec4621b6977a9cfaf48a596f4dd168dcc07d0359f6a29806/protocol/README.md) carries the game ID, match number, player prefixes and turn. Participants rebuild the board from the ordered actions. Four in a Row uses the [experimental range](https://github.com/OllieJC/meshcore-game-protocol/blob/main/GAME_REGISTER.md) and requires peers that agree on these rules. Its ID may change before registration.

**Channels** use MeshCore group-data datagrams. Anyone sharing the channel can read the moves and follow a match from its setup. **DM games** are an Arcade extension. Both ends need a compatible client. The app puts the same binary frame into an encrypted text DM as `~MCGP0/<four hex outer-type digits>/<base64 frame>`. Other clients may show that envelope as text.

**Signatures** are optional and off by default. Enable **Sign turns and ACKs on the companion** to sign setups, moves and ACKs. Mesh Arcade uses the [companion's signing commands](https://github.com/meshcore-dev/MeshCore/blob/main/docs/companion_protocol.md) and verifies the Ed25519 result before sending. The private key stays on the radio. Retries preserve the original signing choice and sign the updated attempt number. Incoming signed frames must verify. The app drops ambiguous prefixes and also accepts unsigned actions from a unique known prefix. Unsigned moves can be impersonated by another channel member.

**Storage** is local to this browser and origin. Switching between localhost and a hosted Worker gives you separate histories. Each station retains up to 256 games and its latest 1,000 text messages. Games are separated by station, channel fingerprint or DM peer, outer type, game ID, match number and participants.

## Chat read status and the radio inbox

**Mark chat messages as read** controls browser-local unread badges. The default marks incoming text when visible in the focused window. **Manually in each conversation** keeps incoming text unread until you press **Mark read** for that destination. The Chat badge counts unread messages across the current station, and the destination selector shows conversation counts. Read status survives reloading.

**Companion inbox** controls fetching from the radio. Stock firmware removes each fetched item from its shared queue. Choose **Leave messages queued on the radio** before connecting if another client should collect them. This pauses fetching text, game turns and ACKs together. An already-issued fetch can finish. Choose **Receive automatically** to resume. The two controls work with stock firmware. [Firmware queue handling](https://github.com/meshcore-dev/MeshCore/blob/main/examples/companion_radio/MyMesh.cpp)

## Deploy to Cloudflare Workers

The Worker serves static assets over HTTPS. Practice, BLE and USB work in supported browsers. MeshCore traffic goes directly between the browser and the companion. The Node TCP bridge, test fixtures, source maps and repository files are excluded from the deployed assets.

Use a current Node.js 24 release to build with the pinned Cloudflare CLI and Vite plugin.

```sh
npm ci
npm test
npm run build
npm run deploy:check
npm run preview
```

The preview starts a local Workers runtime. The deployment check validates the prebuilt bundle without uploading it. [Cloudflare project configuration](cloudflare.config.ts) sets the Worker name to `meshcore-game-arcade`. Choose a different name before deploying if it is already in use in your account.

### Deploy from this repository

The [Worker workflow](.github/workflows/worker.yml) runs tests, builds the app and checks the deployment for pull requests and pushes to `main`. Publishing is manual.

1. Add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` under **Settings → Secrets and variables → Actions**. Use a token scoped to the intended account with permission to deploy Workers. See [Cloudflare's CI guide](https://developers.cloudflare.com/cf/ci/).
2. After merging, open **Actions → Worker → Run workflow** and select `main`. Only this manual run on `main` passes the secrets to the deploy step. It publishes the same build that passed the checks.
3. Open the HTTPS URL from the deploy log. Check the Alpha label and start a practice game. The connection picker should offer BLE and USB.

You can also run `npm run deploy` after building and authenticating the [Cloudflare CLI](https://developers.cloudflare.com/cf/projects/). This command publishes the prebuilt assets.

## Tests and licences

`node --test test/*.test.mjs` runs without installing the cloud build tools. It covers protocol fixtures, both games, simulated transports, queue handling and companion signing. Four in a Row includes a [complete exchange](test/four-vectors.json) with both players' frames. Real radio pairing, signing on hardware and over-the-air delivery still need field testing.

The [app](LICENSE) and [upstream test vectors](test/UPSTREAM-LICENSE) carry MIT licences. The [Bricolage](src/fonts/bricolage-license.txt) and [Plex](src/fonts/plex-license.txt) fonts are bundled with their licences.
