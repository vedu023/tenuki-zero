import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Circle,
  FilePlus2,
  FolderOpen,
  Gamepad2,
  LoaderCircle,
  MoreHorizontal,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  Undo2,
} from 'lucide-react'
import { GoBoard } from './components/Board/GoBoard'
import { SettingsDialog } from './components/Settings/SettingsDialog'
import type { CandidateMove, EngineConfig, EnginePositionRequest, EngineStatusSnapshot } from './features/engine/types'
import { canRedo, canUndo, createGame, currentPosition, goToMove, movesFor, playMove, pointFromGtp, pointLabel, resignGame, type Game, type Stone } from './features/game/game'
import { parseSgf, serializeSgf } from './features/sgf/sgf'
import './styles.css'

type Mode = 'study' | 'play'
type Cue = { point: number; name: string; priority: number; detail: string }
type Toast = { kind: 'neutral' | 'error' | 'success'; message: string } | null
type AnalysisState = 'idle' | 'scanning' | 'local' | 'live'

const defaultEngineConfig: EngineConfig = {
  executablePath: '',
  executablePath9: '',
  networkPath: '',
  networkPath9: '',
  defaultThinkTimeMs: 5000,
  defaultVisits: 0,
  useCpuOnly: true,
}

const disconnectedStatus: EngineStatusSnapshot = { status: 'not-configured', message: 'Engine setup pending.' }

function hasDesktopBridge() {
  return typeof window.tenuki?.getEngineConfig === 'function'
}

function readStoredConfig() {
  try {
    const saved = localStorage.getItem('tenuki-engine-config')
    return saved ? { ...defaultEngineConfig, ...JSON.parse(saved) } : defaultEngineConfig
  } catch {
    return defaultEngineConfig
  }
}

export default function App() {
  const [game, setGame] = useState<Game>(() => createGame(19))
  const [mode, setMode] = useState<Mode>('study')
  const [humanColor, setHumanColor] = useState<Stone>('black')
  const [note, setNote] = useState('')
  const [fileName, setFileName] = useState('Untitled game')
  const [engineConfig, setEngineConfig] = useState<EngineConfig>(readStoredConfig)
  const [engineStatus, setEngineStatus] = useState<EngineStatusSnapshot>(disconnectedStatus)
  const [configReady, setConfigReady] = useState(!hasDesktopBridge())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [analysisState, setAnalysisState] = useState<AnalysisState>('idle')
  const [engineCandidates, setEngineCandidates] = useState<CandidateMove[]>([])
  const [selectedPoint, setSelectedPoint] = useState<number | undefined>()
  const [toast, setToast] = useState<Toast>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const activeAnalysisId = useRef<string | undefined>(undefined)
  const analysisCounter = useRef(0)
  const engineMoveKey = useRef<string | undefined>(undefined)

  const position = currentPosition(game)
  const bridge = hasDesktopBridge() ? window.tenuki : undefined
  const moves = movesFor(game)
  const cues = useMemo(() => makeStudyCues(game), [game])
  const engineConnected = ['ready', 'thinking', 'analyzing'].includes(engineStatus.status)
  const engineReady = engineStatus.status === 'ready'
  const engineColor: Stone = humanColor === 'black' ? 'white' : 'black'
  const gameFinished = position.consecutivePasses >= 2 || Boolean(game.result)
  const playDisabled = gameFinished || (mode === 'play' && (!engineReady || position.currentPlayer !== humanColor))
  const visibleCandidates = analysisState === 'live' ? engineCandidates : []

  useEffect(() => {
    if (!bridge) return
    let mounted = true
    void Promise.all([bridge.getEngineConfig(), bridge.getEngineStatus()]).then(([config, status]) => {
      if (!mounted) return
      setEngineConfig({ ...defaultEngineConfig, ...config })
      setEngineStatus(status)
      setConfigReady(true)
    })
    const removeStatusListener = bridge.onEngineStatus((status) => mounted && setEngineStatus(status))
    const removeAnalysisListener = bridge.onEngineAnalysis((update) => {
      if (!mounted || update.requestId !== activeAnalysisId.current) return
      setEngineCandidates(update.candidates)
      setAnalysisState('live')
    })
    return () => {
      mounted = false
      removeStatusListener()
      removeAnalysisListener()
    }
  }, [bridge])

  useEffect(() => {
    if (!configReady) return
    localStorage.setItem('tenuki-engine-config', JSON.stringify(engineConfig))
    if (bridge) void bridge.saveEngineConfig(engineConfig)
  }, [bridge, configReady, engineConfig])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        invalidateAnalysis()
        setGame((current) => canUndo(current) ? goToMove(current, current.cursor - 1) : current)
      }
      if (event.key === 'ArrowLeft') {
        invalidateAnalysis()
        setGame((current) => goToMove(current, current.cursor - 1))
      }
      if (event.key === 'ArrowRight') {
        invalidateAnalysis()
        setGame((current) => goToMove(current, current.cursor + 1))
      }
      if (event.key === ' ') {
        event.preventDefault()
        if (analysisState === 'live' || analysisState === 'scanning') void stopAnalysis()
        else void runAnalysis()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  })

  useEffect(() => {
    if (mode !== 'play' || !bridge || !engineReady || gameFinished || position.currentPlayer !== engineColor) return
    const key = gameSignature(game)
    if (engineMoveKey.current === key) return
    engineMoveKey.current = key
    void requestEngineMove(game, engineColor, key)
  }, [bridge, mode, engineReady, game, gameFinished, position.currentPlayer, engineColor])

  function newGame(size = game.size) {
    invalidateAnalysis()
    engineMoveKey.current = undefined
    setGame(createGame(size))
    setFileName(`Untitled ${size}x${size}`)
    setNote('')
    setToast({ kind: 'neutral', message: `Started a fresh ${size}x${size} board.` })
  }

  function chooseHumanColor(nextColor: Stone) {
    setHumanColor(nextColor)
    engineMoveKey.current = undefined
    newGame(game.size)
  }

  function invalidateAnalysis() {
    activeAnalysisId.current = undefined
    setSelectedPoint(undefined)
    setEngineCandidates([])
    setAnalysisState('idle')
    if (bridge && engineStatus.status === 'analyzing') void bridge.stopAnalysis()
  }

  function handlePlay(point: number) {
    if (mode === 'play' && !engineReady) {
      setSettingsOpen(true)
      setToast({ kind: 'neutral', message: 'Connect Leela Zero before starting a game against it.' })
      return
    }
    if (mode === 'play' && position.currentPlayer !== humanColor) return
    const result = playMove(game, point)
    if (!result.game) {
      setToast({ kind: 'error', message: result.error ?? 'That move is not legal.' })
      return
    }
    invalidateAnalysis()
    setGame(result.game)
  }

  function pass() {
    if (mode === 'play' && (!engineReady || position.currentPlayer !== humanColor)) return
    const result = playMove(game, null)
    if (result.game) {
      invalidateAnalysis()
      setGame(result.game)
    }
  }

  async function requestEngineMove(snapshot: Game, color: Stone, expectedSignature: string) {
    const result = await bridge?.generateEngineMove(toEnginePosition(snapshot), color, engineConfig.defaultThinkTimeMs)
    if (!result) return
    if (!result.ok || !result.move) {
      engineMoveKey.current = undefined
      setToast({ kind: 'error', message: result.message })
      return
    }
    const engineMove = result.move
    setGame((current) => {
      if (gameSignature(current) !== expectedSignature) return current
      if (engineMove === 'RESIGN') return resignGame(current)
      const point = pointFromGtp(engineMove, current.size)
      if (point === undefined) {
        setToast({ kind: 'error', message: 'Leela Zero returned a move outside this board.' })
        return current
      }
      const play = playMove(current, point)
      if (!play.game) {
        setToast({ kind: 'error', message: play.error ?? 'Leela Zero returned an illegal move.' })
        return current
      }
      return play.game
    })
  }

  async function runAnalysis() {
    setSelectedPoint(undefined)
    setEngineCandidates([])
    if (!bridge || !engineReady) {
      activeAnalysisId.current = undefined
      setAnalysisState('scanning')
      window.setTimeout(() => setAnalysisState('local'), 360)
      return
    }
    const requestId = `analysis-${Date.now()}-${++analysisCounter.current}`
    activeAnalysisId.current = requestId
    setAnalysisState('scanning')
    const result = await bridge.analyzePosition(toEnginePosition(game), requestId)
    if (!result.ok && activeAnalysisId.current === requestId) {
      activeAnalysisId.current = undefined
      setAnalysisState('idle')
      setToast({ kind: 'error', message: result.message })
    }
  }

  async function stopAnalysis() {
    activeAnalysisId.current = undefined
    setAnalysisState('idle')
    setEngineCandidates([])
    setSelectedPoint(undefined)
    if (!bridge) return
    const result = await bridge.stopAnalysis()
    if (!result.ok) setToast({ kind: 'error', message: result.message })
  }

  async function connectEngine() {
    if (!bridge) {
      setEngineStatus({ status: 'error', message: 'Engine setup is available in the desktop app.' })
      return
    }
    setEngineStatus({ status: 'starting', message: 'Loading network…' })
    const status = await bridge.connectEngine(engineConfig)
    setEngineStatus(status)
    if (status.status === 'ready') setToast({ kind: 'success', message: status.message })
  }

  async function disconnectEngine() {
    await stopAnalysis()
    const result = await bridge?.disconnectEngine()
    if (result) setToast({ kind: 'neutral', message: result.message })
  }

  function updateEngineConfig(next: EngineConfig) {
    setEngineConfig(next)
    if (engineConnected && bridge) {
      void bridge.disconnectEngine()
      setEngineStatus({ status: 'not-configured', message: 'Settings changed. Connect the engine to apply them.' })
    }
  }

  async function chooseExecutable(size: 9 | 19) {
    const selected = await bridge?.chooseEngineExecutable()
    if (selected) updateEngineConfig(size === 9 ? { ...engineConfig, executablePath9: selected } : { ...engineConfig, executablePath: selected })
  }

  async function chooseNetwork(size: 9 | 19) {
    const selected = await bridge?.chooseNetworkFile()
    if (selected) updateEngineConfig(size === 9 ? { ...engineConfig, networkPath9: selected } : { ...engineConfig, networkPath: selected })
  }

  async function findInstallations() {
    const paths = await bridge?.findEngineExecutables() ?? []
    if (paths.length) setToast({ kind: 'success', message: `Found ${paths[0]}.` })
    else setToast({ kind: 'neutral', message: 'No common Leela Zero installation was found.' })
    return paths
  }

  async function openSgf() {
    if (bridge) {
      const result = await bridge.openSgf()
      if (result) loadSgf(result.content, result.filePath.split('/').pop()?.replace(/\.sgf$/i, '') ?? 'Imported game')
      return
    }
    fileInput.current?.click()
  }

  async function loadSelectedFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    loadSgf(await file.text(), file.name.replace(/\.sgf$/i, 'Imported game'))
    event.target.value = ''
  }

  function loadSgf(content: string, nextFileName: string) {
    try {
      const parsed = parseSgf(content)
      invalidateAnalysis()
      engineMoveKey.current = undefined
      setGame(parsed.game)
      setNote(parsed.note)
      setFileName(nextFileName)
      setToast({ kind: 'success', message: `Opened ${nextFileName}.` })
    } catch (error) {
      setToast({ kind: 'error', message: error instanceof Error ? error.message : 'Could not read that SGF.' })
    }
  }

  async function saveSgf() {
    const content = serializeSgf(game, note)
    if (bridge) {
      const savedPath = await bridge.saveSgf(content, `${fileName}.sgf`)
      if (savedPath) {
        setFileName(savedPath.split('/').pop()?.replace(/\.sgf$/i, '') ?? fileName)
        setToast({ kind: 'success', message: 'Game saved.' })
      }
      return
    }
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(new Blob([content], { type: 'application/x-go-sgf' }))
    anchor.download = `${fileName.replace(/\s+/g, '-').toLowerCase() || 'game'}.sgf`
    anchor.click()
    URL.revokeObjectURL(anchor.href)
    setToast({ kind: 'success', message: 'SGF downloaded.' })
  }

  function goTo(cursor: number) {
    invalidateAnalysis()
    setGame((current) => goToMove(current, cursor))
  }

  const currentTurnLabel = mode === 'play'
    ? game.result ? game.result : gameFinished ? 'Game complete' : position.currentPlayer === humanColor ? 'Your turn' : `${engineStatus.name ?? 'Engine'} turn`
    : game.result ? game.result : gameFinished ? 'Game complete' : `${capitalize(position.currentPlayer)} stone`

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand" aria-label="Tenuki study desk">
          <div className="brand-stones"><i /><b /></div>
          <span>TENUKI</span>
        </div>
        <nav className="mode-switcher" aria-label="App mode">
          <button className={mode === 'study' ? 'active' : ''} onClick={() => setMode('study')}><Sparkles size={15} />Study</button>
          <button className={mode === 'play' ? 'active' : ''} onClick={() => setMode('play')}><Gamepad2 size={15} />Play</button>
        </nav>
        <div className="top-actions">
          <button className="icon-button" title="New game" aria-label="New game" onClick={() => newGame()}><FilePlus2 size={18} /></button>
          <button className="icon-button" title="Open SGF" aria-label="Open SGF" onClick={openSgf}><FolderOpen size={18} /></button>
          <button className="icon-button" title="Save SGF" aria-label="Save SGF" onClick={saveSgf}><Save size={18} /></button>
          <span className="toolbar-divider" />
          <button className="analyze-button" onClick={() => void (analysisState === 'live' || analysisState === 'scanning' ? stopAnalysis() : runAnalysis())}>
            {analysisState === 'scanning' ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
            {analysisState === 'live' ? 'Stop analysis' : analysisState === 'scanning' ? 'Reading board' : 'Analyze'}
          </button>
          <button className="icon-button" title="Engine settings" aria-label="Engine settings" onClick={() => setSettingsOpen(true)}><Settings2 size={18} /></button>
        </div>
      </header>

      <div className="workbench">
        <aside className="left-panel">
          <section className="session-section">
            <div className="eyebrow">SESSION</div>
            <h1>{fileName}</h1>
            <div className="board-size-row" aria-label="Board size">
              {[9, 13, 19].map((size) => <button key={size} className={game.size === size ? 'selected' : ''} onClick={() => newGame(size)}>{size}</button>)}
              <span>board</span>
            </div>
            {mode === 'play' && <div className="play-setup">
              <div className="eyebrow">PLAY AS</div>
              <div className="color-choice" role="group" aria-label="Your stone color">
                <button className={humanColor === 'black' ? 'selected' : ''} onClick={() => chooseHumanColor('black')}><span className="tiny-stone black" />Black</button>
                <button className={humanColor === 'white' ? 'selected' : ''} onClick={() => chooseHumanColor('white')}><span className="tiny-stone white" />White</button>
              </div>
              {!engineConnected && <button className="play-connect" onClick={() => setSettingsOpen(true)}>Connect Leela Zero</button>}
            </div>}
          </section>

          <section className="turn-card">
            <div className="turn-token"><span className={`player-stone ${position.currentPlayer}`} /></div>
            <div>
              <span className="eyebrow">{mode === 'play' ? 'GAME' : 'TO PLAY'}</span>
              <strong>{currentTurnLabel}</strong>
            </div>
            <div className="capture-count" title="Captures">
              <span>◉ {position.captures.black}</span><span>○ {position.captures.white}</span>
            </div>
          </section>

          <section className="move-section">
            <div className="section-heading"><span>Move record</span><span>{moves.length} moves</span></div>
            <ol className="move-list">
              <li className={game.cursor === 0 ? 'current' : ''}>
                <button onClick={() => goTo(0)}><span>0</span><span>Start</span></button>
              </li>
              {moves.map((move, index) => (
                <li key={`${move.number}-${index}`} className={game.cursor === index + 1 ? 'current' : ''}>
                  <button onClick={() => goTo(index + 1)}>
                    <span>{move.number}</span>
                    <span className={`tiny-stone ${move.player}`} />
                    <strong>{pointLabel(move.point, game.size)}</strong>
                    {move.captures > 0 && <em>+{move.captures}</em>}
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <section className="notes-section">
            <label className="section-heading" htmlFor="study-note"><span>Study note</span></label>
            <textarea id="study-note" value={note} placeholder="A thought worth keeping…" onChange={(event) => setNote(event.target.value)} />
          </section>
        </aside>

        <section className="board-stage">
          <div className="board-stage-header">
            <div>
              <div className="eyebrow">{mode === 'study' ? 'STUDY POSITION' : 'PLAYING LEELA ZERO'}</div>
              <div className="position-label">Move {game.cursor} <span>·</span> {game.size} × {game.size}</div>
            </div>
            <div className="board-tools">
              <button className="icon-button" title="Previous move" aria-label="Previous move" disabled={!canUndo(game)} onClick={() => goTo(game.cursor - 1)}><ChevronLeft size={19} /></button>
              <button className="icon-button" title="Next move" aria-label="Next move" disabled={!canRedo(game)} onClick={() => goTo(game.cursor + 1)}><ChevronRight size={19} /></button>
              <button className="icon-button" title="Undo move" aria-label="Undo move" disabled={!canUndo(game)} onClick={() => goTo(game.cursor - 1)}><Undo2 size={17} /></button>
              <button className="icon-button" title="Restart game" aria-label="Restart game" onClick={() => newGame(game.size)}><RotateCcw size={16} /></button>
            </div>
          </div>
          <GoBoard size={game.size} position={position} previewPoint={selectedPoint} disabled={playDisabled} onPlay={handlePlay} />
          <div className="board-footer">
            <span>{game.result ? `Game result: ${game.result}` : gameFinished ? 'Two passes. The game is ready to review.' : selectedPoint !== undefined ? `Candidate preview: ${pointLabel(selectedPoint, game.size)}` : mode === 'play' && !engineConnected ? 'Connect Leela Zero to play this board.' : mode === 'play' && position.currentPlayer === engineColor ? `${engineStatus.name ?? 'Leela Zero'} is thinking…` : 'Place a stone to continue.'}</span>
            <div>
              <button className="quiet-button" onClick={pass} disabled={playDisabled}>Pass</button>
              <button className="quiet-button" onClick={() => setGame((current) => resignGame(current))} disabled={playDisabled}>Resign</button>
            </div>
          </div>
        </section>

        <aside className="right-panel">
          <section className="analysis-section">
            <div className="panel-title-row">
              <div>
                <div className="eyebrow">ANALYSIS</div>
                <h2>{analysisState === 'live' ? 'Live candidates' : analysisState === 'local' ? 'Study cues' : 'Position lens'}</h2>
              </div>
              <button className="icon-button subtle" title="Stop analysis" aria-label="Stop analysis" disabled={analysisState !== 'live' && analysisState !== 'scanning'} onClick={() => void stopAnalysis()}><MoreHorizontal size={19} /></button>
            </div>
            {analysisState === 'idle' && <div className="analysis-empty">
              <Sparkles size={22} />
              <p>{engineReady ? 'Ask Leela Zero to read this exact position.' : 'Connect Leela Zero for live candidates, visits, and win rates.'}</p>
              <button className="quiet-button" onClick={() => void runAnalysis}>Analyze board</button>
            </div>}
            {analysisState === 'scanning' && <div className="analysis-empty scanning"><LoaderCircle size={23} className="spin" /><p>{engineReady ? 'Leela Zero is building its search…' : 'Finding the important intersections…'}</p></div>}
            {analysisState === 'local' && <CueList cues={cues} size={game.size} selectedPoint={selectedPoint} onSelect={setSelectedPoint} />}
            {analysisState === 'live' && <EngineCandidateList candidates={visibleCandidates} size={game.size} selectedPoint={selectedPoint} onSelect={setSelectedPoint} />}
          </section>

          <section className="engine-section">
            <div className={`engine-dot ${engineConnected ? 'ready' : ''}`} />
            <div>
              <span className="eyebrow">LEELA ZERO</span>
              <strong>{engineStatus.status === 'thinking' ? 'Thinking' : engineStatus.status === 'analyzing' ? 'Analyzing' : engineConnected ? engineStatus.name ?? 'Engine ready' : engineStatus.status === 'error' ? 'Connection issue' : 'Not connected'}</strong>
            </div>
            <button className="link-button" onClick={() => setSettingsOpen(true)}>{engineConnected ? 'Manage' : 'Set up'}</button>
          </section>

          <section className="review-section">
            <div className="eyebrow">REVIEW</div>
            <div className="review-meter"><span style={{ width: `${Math.min(100, (game.cursor / Math.max(1, moves.length)) * 100)}%` }} /></div>
            <div className="review-caption"><span>Move {game.cursor}</span><span>{moves.length ? `${moves.length - game.cursor} ahead` : 'Opening position'}</span></div>
            <div className="review-controls">
              <button className="icon-button" title="Back" aria-label="Back" disabled={!canUndo(game)} onClick={() => goTo(game.cursor - 1)}><ChevronLeft size={18} /></button>
              <button className="icon-button" title="Forward" aria-label="Forward" disabled={!canRedo(game)} onClick={() => goTo(game.cursor + 1)}><ChevronRight size={18} /></button>
              <button className="quiet-button" onClick={() => goTo(game.timeline.length - 1)}>Latest</button>
            </div>
          </section>
        </aside>
      </div>

      <footer className="statusbar">
        <span className={`status-indicator ${engineConnected ? 'ready' : ''}`} />
        <span>{engineStatus.message}</span>
        <span className="status-shortcuts"><kbd>←</kbd><kbd>→</kbd> review <kbd>Space</kbd> analyze</span>
      </footer>
      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.message}</div>}
      <input ref={fileInput} type="file" accept=".sgf,application/x-go-sgf" hidden onChange={loadSelectedFile} />
      {settingsOpen && <SettingsDialog config={engineConfig} status={engineStatus} onChange={updateEngineConfig} onConnect={() => void connectEngine()} onDisconnect={() => void disconnectEngine()} onChooseExecutable={(size) => void chooseExecutable(size)} onChooseNetwork={(size) => void chooseNetwork(size)} onFindInstallations={findInstallations} onClose={() => setSettingsOpen(false)} />}
    </main>
  )
}

function CueList({ cues, size, selectedPoint, onSelect }: { cues: Cue[]; size: number; selectedPoint?: number; onSelect: (point: number) => void }) {
  return <div className="cue-list">
    {cues.map((cue, index) => <button key={cue.point} className={`cue-row ${selectedPoint === cue.point ? 'selected' : ''}`} onClick={() => onSelect(cue.point)}>
      <span className="cue-index">{index + 1}</span>
      <span className="cue-move">{pointLabel(cue.point, size)}</span>
      <span className="cue-copy"><strong>{cue.name}</strong><small>{cue.detail}</small></span>
      <span className="cue-priority"><i style={{ '--bar': `${cue.priority}%` } as CSSProperties} />{cue.priority}</span>
    </button>)}
  </div>
}

function EngineCandidateList({ candidates, size, selectedPoint, onSelect }: { candidates: CandidateMove[]; size: number; selectedPoint?: number; onSelect: (point: number) => void }) {
  if (!candidates.length) return <div className="analysis-empty scanning"><LoaderCircle size={23} className="spin" /><p>Leela Zero is expanding the search tree…</p></div>
  return <div className="cue-list">
    {candidates.map((candidate, index) => {
      const point = pointFromGtp(candidate.move, size)
      const selectable = point !== undefined && point !== null
      return <button key={`${candidate.move}-${index}`} className={`cue-row ${selectedPoint === point ? 'selected' : ''}`} disabled={!selectable} onClick={() => selectable && onSelect(point)}>
        <span className="cue-index">{index + 1}</span>
        <span className="cue-move">{candidate.move}</span>
        <span className="cue-copy"><strong>{candidate.visits.toLocaleString()} visits</strong><small>{candidate.pv.slice(1, 4).join(' ') || 'Principal variation forming'}</small></span>
        <span className="cue-priority"><i style={{ '--bar': `${Math.min(100, candidate.winrate)}%` } as CSSProperties} />{candidate.winrate.toFixed(1)}%</span>
      </button>
    })}
  </div>
}

function toEnginePosition(game: Game): EnginePositionRequest {
  return {
    size: game.size,
    komi: game.komi,
    moves: movesFor(game).map((move) => ({ player: move.player, move: pointLabel(move.point, game.size) })),
  }
}

function gameSignature(game: Game) {
  return `${game.size}:${game.komi}:${game.result ?? ''}:${toEnginePosition(game).moves.map((move) => `${move.player[0]}${move.move}`).join(',')}`
}

function capitalize(value: string) {
  return value.slice(0, 1).toUpperCase() + value.slice(1)
}

function makeStudyCues(game: Game): Cue[] {
  const position = currentPosition(game)
  const size = game.size
  const offset = size === 9 ? 2 : 3
  const center = Math.floor(size / 2)
  const anchors = [
    [offset, offset, 'Claim a corner', 'A quiet base with room to develop.'],
    [size - offset - 1, offset, 'Balance the board', 'Keep the position from tilting too early.'],
    [offset, size - offset - 1, 'Build a base', 'A natural point for the next exchange.'],
    [size - offset - 1, size - offset - 1, 'Keep options open', 'Flexible shape before committing.'],
    [center, center, 'Set the direction', 'Central influence connects the position.'],
  ] as const
  const openAnchors = anchors
    .map(([column, row, name, detail]) => ({ point: row * size + column, name, detail }))
    .filter((cue) => !position.board[cue.point])
  const remaining = position.board.map((stone, point) => stone ? null : point).filter((point): point is number => point !== null)
  const fallback = remaining.sort((left, right) => distanceToCenter(left, size) - distanceToCenter(right, size))
  const points = [...openAnchors, ...fallback.map((point) => ({ point, name: 'Settle the center', detail: 'A steady connection point.' }))]
  return points.slice(0, 4).map((cue, index) => ({ ...cue, priority: 94 - index * 9 }))
}

function distanceToCenter(point: number, size: number) {
  const center = (size - 1) / 2
  return Math.abs((point % size) - center) + Math.abs(Math.floor(point / size) - center)
}
