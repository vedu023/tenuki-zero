# Tenuki Zero

**A quiet, board-first desktop desk for learning and playing Go with Leela Zero.**

Tenuki Zero keeps the center of attention on the board. It gives learners a direct path from a move to its engine candidates, and gives casual players a low-friction local opponent without turning into a full SGF editor.

## What You Can Do

- Start a 9x9, 13x13, or 19x19 game with local rules for captures, suicide, simple ko, passing, undo, and review navigation.
- Play Leela Zero with selectable human colour, thinking-time and strength controls, pass and resign handling, and an interaction lock while the engine thinks.
- Analyze the current position with live `lz-analyze` candidates, visit counts, win rates, policy priority, principal variations, and board previews.
- Open and save main-line SGF games, including a persistent study note.
- Set up executables and weights through native file pickers, retain the configuration locally, and see clear engine status throughout the app.

## Run Locally

Prerequisites: Node.js 22+ and npm.

```bash
npm install
npm run dev
```

This starts Vite and opens the Electron app. The development page is also available at `http://localhost:5173`.

## Engine Setup

Tenuki Zero runs Leela Zero as a persistent GTP process. Choose matching executable and network pairs in **Settings**, then select **Connect engine**. The app replays the current board position before every engine command and switches the complete pair when a game changes size.

| Board | Engine support | What to configure |
| --- | --- | --- |
| 19x19 | Ready | A standard 19x19 `leelaz` executable and 19x19 weights. |
| 9x9 | Ready | A 9x9-built `leelaz` executable and 9x9 weights. |
| 13x13 | Local study | A separately built 13x13 executable and 13x13 weights are required for engine play. |

The default CPU backend avoids first-run OpenCL tuning on recent Macs. Switch to the automatic GPU backend only when that environment has been tuned and verified.

See [macOS engine provisioning](docs/engine-setup-macos.md) for the verified Homebrew and 9x9 build path.

## Architecture

```text
Electron main process
  └─ LeelaProcess: process lifecycle, GTP queue, position sync, analysis stream
       └─ GtpClient: command/reply framing and lz-analyze interruption

React renderer
  ├─ board and local game state
  ├─ play and review flows
  ├─ analysis candidates and preview state
  └─ context-isolated Electron bridge
```

Raw GTP lines never enter the React layer. The Electron engine service owns parsing, lifecycle recovery, and GTP synchronization.

## Development Checks

```bash
npm run typecheck
npm run test:engine
npm run build
```

`test:engine` covers GTP framing and Leela Zero analysis-line parsing. The production build compiles both the React renderer and Electron main process.

## Scope

Tenuki Zero is deliberately a study-and-play application, not a replacement for advanced SGF editors. It prioritizes smooth board interaction, approachable engine setup, and useful review signals over deep tree editing, cloud accounts, multiplayer, or network training.

## Credits

Tenuki Zero communicates with [Leela Zero](https://github.com/leela-zero/leela-zero) through GTP. The macOS guide notes the compatible 9x9 weights used during validation from the [LazyBaduk 0.6 release](https://github.com/inclement/LazyBaduk/releases/tag/0.6).
