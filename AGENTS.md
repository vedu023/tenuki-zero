# Leela Zero Learning GUI Plan

## Objective
Build a **simple, smooth, Mac-friendly desktop GUI** for Leela Zero focused on two use cases only: **learning** and **playing**. The GUI should avoid feature bloat and center the experience around board interaction, engine setup, lightweight analysis, and clean review flows. Leela Zero itself is the engine, while a GUI handles board rendering, SGF interaction, and engine communication over GTP (Go Text Protocol).[1][2]

## Product scope
The product should feel closer to a focused study tool than a full professional SGF editor. Sabaki demonstrates that a cross-platform GUI can manage boards, SGF, and GTP engines, while Lizzie shows the value of live Leela Zero analysis such as win-rate views and candidate move exploration.[3][2][4]

### Primary goals
- Smooth board interaction.
- Very easy engine setup.
- Simple play vs engine.
- Learn from analysis and game review.
- Mac-first UX, but architecture should remain cross-platform.

### Non-goals
- Full Sabaki replacement.
- Advanced SGF tree editing for power users.
- Cloud sync, accounts, or multiplayer server features.
- Plugin ecosystem.
- Training or modifying Leela Zero networks.

## User stories
### Beginner learner
- Wants to install the app and point it to Leela Zero without terminal-heavy setup.
- Wants to click on a move and immediately see top candidate moves and win-rate hints.
- Wants to review mistakes after a game.

### Casual player
- Wants to start a new 9x9, 13x13, or 19x19 game quickly.
- Wants adjustable engine strength and thinking time.
- Wants to save and reopen games.

### Study-focused user
- Wants to load SGF files.
- Wants a lightweight review mode with move list, comments, and engine suggestions.
- Wants a clean board-first interface with minimal clutter.

## Recommended product shape
A **desktop app** is the best fit because Leela Zero is a local engine process and the GUI needs reliable filesystem access, engine process management, and low-friction setup. Sabaki is already a modern desktop Go GUI and supports GTP-based engines, which validates this architecture choice.[5][2]

### Recommended stack
- **Shell:** Electron.
- **Frontend:** React + TypeScript.
- **Board rendering:** SVG for clarity and easier overlays.
- **State:** Zustand or Redux Toolkit; keep it lightweight.
- **Desktop bridge:** Electron main process spawning Leela Zero.
- **Persistence:** simple local JSON config plus SGF files on disk.

Electron is a practical choice because Sabaki itself is Electron-based, which shows the stack works well for a Go GUI.[6][5]

## Core architecture
### 1. UI layer
Responsible for board display, move tree, controls, analysis panel, settings modal, and play/review screens.

### 2. App state layer
Tracks board state, current game, SGF tree, engine status, analysis stream, app settings, and review annotations.

### 3. Engine bridge
Runs Leela Zero as a child process, sends GTP commands, reads stdout, parses responses, and pushes structured updates to the UI. Sabaki’s engine model shows the importance of clean GTP integration for interoperability.[2]

### 4. File layer
Loads and saves SGF, stores preferences, and remembers recent engine path/network path selections.

## MVP feature set
### A. Engine setup
- Settings screen for Leela Zero executable path.
- Settings screen for network/weights path.
- Test connection button.
- Simple engine status indicator: not configured, ready, analyzing, thinking, error.
- Preset templates for common install locations on macOS.

### B. Board and play
- New game with board sizes 9x9, 13x13, 19x19.
- Human vs engine and local review board.
- Place stones, pass, resign, undo last move.
- Move list and current player indicator.
- Adjustable komi and handicap later; keep optional in MVP.

### C. Learning and analysis
- Analyze current position.
- Show top candidate moves.
- Show lightweight win-rate or confidence display.
- Click a candidate move to preview variation.
- Review mode for stepping through a completed game.
- Mark obvious mistakes or swing points.

Lizzie is specifically known as an interface for real-time Leela Zero analysis and highlights live search probabilities, win-rate graphing, and automatic analysis workflows, which makes it a strong reference for the learning side of the product.[4][1]

### D. SGF basics
- Open SGF.
- Save SGF.
- Save As.
- Minimal comments support.
- Simple variation browsing, but no advanced editor complexity in v1.

## UX principles
### Board first
The board should dominate the screen. Secondary panels should never feel heavier than the board itself.

### Smooth over clever
Avoid dense toolbars and hidden gestures. Use clear buttons, keyboard shortcuts, and predictable panels.

### Progressive disclosure
Beginner-facing mode should expose only a few actions: New Game, Open SGF, Analyze, Play, Review, Settings. More detailed controls can live behind collapsible panels.

### Fast feedback
Every engine action should return immediate visible state: spinner, “engine thinking,” candidate moves loading, or error text.

### Mac-friendly feel
Use native-feeling spacing, restrained typography, and minimal chrome. The app should feel closer to a lightweight study app than a game launcher.

## Proposed screens
### 1. Home
- New game.
- Open SGF.
- Resume recent game.
- Engine setup status.

### 2. Main board screen
- Large board center.
- Right panel: move list and analysis.
- Top bar: new game, open, save, analyze, play/pause engine, settings.
- Bottom status bar: engine state, network loaded, current turn.

### 3. Settings
- Engine executable path.
- Network path.
- Board theme.
- Analysis depth/time.
- Engine strength presets.

### 4. Review mode
- Move slider or move list.
- Candidate move panel.
- Swing markers for mistakes.
- Notes/comments.

## Interaction model
### Playing vs engine
1. User starts a new game.
2. User chooses board size and side.
3. App initializes engine and board.
4. User plays a move.
5. GUI sends GTP command.
6. Engine responds with move.
7. Board updates and logs move.

### Position analysis
1. User clicks Analyze.
2. GUI sends current board position to engine.
3. Engine begins analysis stream.
4. UI displays candidate moves, principal variation, and summary strength signal.
5. User clicks a candidate to inspect a line.

### SGF review
1. User opens SGF.
2. UI parses tree and displays move list.
3. User steps through moves.
4. Engine analysis can be requested on selected moves only.

## Suggested folders
```text
leela-zero-gui/
  electron/
    main.ts
    preload.ts
    engine/
      leelaProcess.ts
      gtpClient.ts
      parser.ts
  src/
    app/
      store/
      routes/
    components/
      Board/
      AnalysisPanel/
      MoveList/
      Settings/
      StatusBar/
    features/
      engine/
      sgf/
      game/
      review/
    utils/
    styles/
  assets/
  package.json
```

## Main modules
### Engine manager
Responsibilities:
- Spawn and stop Leela Zero.
- Validate executable path.
- Validate network path.
- Queue commands.
- Parse GTP responses.
- Emit structured events to renderer.

### Game state manager
Responsibilities:
- Maintain board state.
- Maintain move history.
- Support undo/redo for local actions.
- Track captures, turn, pass state, and result.

### Analysis manager
Responsibilities:
- Request analysis for current move.
- Normalize candidate move output.
- Track best line and stats.
- Cancel stale analysis when position changes.

### SGF manager
Responsibilities:
- Parse SGF.
- Serialize SGF.
- Preserve comments and simple variations.

## Data model sketch
```ts
interface EngineConfig {
  executablePath: string
  networkPath: string
  defaultVisits?: number
  defaultThinkTimeMs?: number
}

interface CandidateMove {
  move: string
  visits?: number
  winrate?: number
  policy?: number
  pv?: string[]
}

interface AnalysisState {
  active: boolean
  candidates: CandidateMove[]
  selectedMove?: string
  engineStatus: 'idle' | 'starting' | 'ready' | 'thinking' | 'error'
  error?: string
}
```

## Phased delivery plan
### Phase 1: Foundation
- Electron shell.
- React app scaffold.
- Theme and layout system.
- SVG board rendering.
- Local game state without engine.

### Phase 2: Engine integration
- Spawn Leela Zero.
- Basic GTP command flow.
- Test engine configuration.
- Human vs engine play loop.

### Phase 3: Learning features
- Analyze position.
- Candidate move display.
- Variation preview.
- Move-by-move review mode.

### Phase 4: SGF support
- Open/save SGF.
- Recent files.
- Comments.
- Minimal variation support.

### Phase 5: Polish
- Keyboard shortcuts.
- Better status handling.
- Smooth animations.
- Error states.
- macOS packaging and onboarding.

## Nice UI details
- Gentle stone placement animation.
- Faint hover marker on legal intersections.
- Candidate move heat hints that do not clutter the board.
- Smooth panel transitions.
- Dark and light theme.
- Clean typography and restrained color use.

## Key technical risks
### Engine output variability
Leela Zero versions and setups may differ in how analysis details are exposed, so the parser should be defensive and the UI should degrade gracefully to simpler output when detailed stats are unavailable.[1]

### Process lifecycle
Engine child processes can hang or fail on bad paths, missing network files, or incompatible builds. The app needs strong validation and visible recovery options.[2][1]

### Overbuilding the editor
Trying to match Sabaki’s full editing capability would drag the project away from the stated objective of a simple learning-and-play GUI. Sabaki already covers a much broader editor surface.[3][5]

## Agent implementation guidance
### Product rule
Whenever there is a trade-off, choose **simplicity and smoothness** over breadth.

### UX rule
Every screen should answer one question clearly:
- Home: what do you want to do?
- Board: what is happening now?
- Review: why was this move good or bad?
- Settings: is the engine ready?

### Engineering rule
Keep engine I/O isolated behind one service boundary. The React UI should never parse raw GTP lines directly.

### Design rule
Use a board-first layout and keep the right-side analysis panel compact. No crowded ribbons, no complex nested menus, and no overwhelming statistics.

## Definition of done for MVP
The project is ready when a user can:
1. Install the app.
2. Select the Leela Zero binary and network file.
3. Start a new 9x9 or 19x19 game.
4. Play against the engine.
5. Open an SGF and review it.
6. Analyze a position and inspect candidate moves.
7. Save progress without touching the terminal.

## Build recommendation
Start with **Electron + React + TypeScript**, copy the architectural lessons from Sabaki’s GTP-based engine integration, and borrow only the learning-centric analysis ideas from Lizzie. That keeps the project aligned with the real objective: a clean Leela Zero study-and-play app rather than a heavy editor.[2][3][4]
