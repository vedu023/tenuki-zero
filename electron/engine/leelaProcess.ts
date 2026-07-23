import { constants, existsSync, promises as fs } from 'node:fs'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { GtpClient } from './gtpClient'
import { normalizeGtpMove, parseAnalysisLine } from './parser'
import type { AnalysisUpdate, EngineActionResult, EngineConfig, EngineMoveResult, EnginePositionRequest, EngineStatusSnapshot } from './types'

type StatusListener = (status: EngineStatusSnapshot) => void
type AnalysisListener = (update: AnalysisUpdate) => void

export class LeelaProcess {
  private child?: ChildProcessWithoutNullStreams
  private client?: GtpClient
  private config?: EngineConfig
  private activeNetworkPath?: string
  private name?: string
  private version?: string
  private analysisAvailable = false
  private status: EngineStatusSnapshot = { status: 'not-configured', message: 'Engine setup pending.' }
  private statusListeners = new Set<StatusListener>()
  private analysisListeners = new Set<AnalysisListener>()
  private queue: Promise<void> = Promise.resolve()

  onStatus(listener: StatusListener) {
    this.statusListeners.add(listener)
    return () => this.statusListeners.delete(listener)
  }

  onAnalysis(listener: AnalysisListener) {
    this.analysisListeners.add(listener)
    return () => this.analysisListeners.delete(listener)
  }

  getStatus() {
    return this.status
  }

  async connect(config: EngineConfig) {
    return this.run(() => this.connectInternal(config, 19))
  }

  async disconnect(): Promise<EngineActionResult> {
    return this.run(async () => {
      await this.disconnectInternal(true)
      return { ok: true, message: 'Engine disconnected.' }
    })
  }

  async generateMove(position: EnginePositionRequest, color: 'black' | 'white', thinkTimeMs: number): Promise<EngineMoveResult> {
    return this.run(async () => {
      try {
        await this.ensurePositionEngine(position.size)
        const client = await this.readyClient()
        await this.synchronize(position, thinkTimeMs)
        this.setStatus('thinking', `${this.name ?? 'Leela Zero'} is thinking…`)
        const response = await client.command(`genmove ${color}`, Math.max(30_000, thinkTimeMs + 25_000))
        const move = normalizeGtpMove(response)
        this.setStatus('ready', `Ready · ${this.name ?? 'Leela Zero'}`)
        return { ok: true, move, message: `${this.name ?? 'Leela Zero'} played ${move}.` }
      } catch (error) {
        this.setStatus('error', messageFor(error))
        return { ok: false, message: messageFor(error) }
      }
    })
  }

  async analyze(position: EnginePositionRequest, requestId: string): Promise<EngineActionResult> {
    return this.run(async () => {
      try {
        await this.ensurePositionEngine(position.size)
        if (!this.analysisAvailable) return { ok: false, message: 'This Leela Zero build supports play but does not expose live lz-analyze output.' }
        const client = await this.readyClient()
        await this.synchronize(position, this.config?.defaultThinkTimeMs ?? 5000)
        this.setStatus('analyzing', 'Live analysis running…')
        await client.startAnalysis(`lz-analyze ${position.moves.length % 2 === 0 ? 'black' : 'white'} interval 100 minmoves 5`, (line) => {
          const candidates = parseAnalysisLine(line)
          if (candidates.length) this.emitAnalysis({ requestId, candidates: candidates.slice(0, 5) })
        })
        return { ok: true, message: 'Live analysis started.' }
      } catch (error) {
        this.setStatus('error', messageFor(error))
        return { ok: false, message: messageFor(error) }
      }
    })
  }

  async stopAnalysis(): Promise<EngineActionResult> {
    return this.run(async () => {
      try {
        if (this.client?.isAnalyzing) await this.client.interruptAnalysis()
        if (this.client) this.setStatus('ready', `Ready · ${this.name ?? 'Leela Zero'}`)
        return { ok: true, message: 'Analysis stopped.' }
      } catch (error) {
        this.setStatus('error', messageFor(error))
        return { ok: false, message: messageFor(error) }
      }
    })
  }

  private run<T>(operation: () => Promise<T>) {
    const next = this.queue.then(operation, operation)
    this.queue = next.then(() => undefined, () => undefined)
    return next
  }

  private async readyClient() {
    if (!this.client || this.status.status === 'error') throw new Error('Connect Leela Zero in Settings before using the engine.')
    if (this.client.isAnalyzing) await this.client.interruptAnalysis()
    return this.client
  }

  private async ensurePositionEngine(size: number) {
    const config = this.config
    if (!config) throw new Error('Connect Leela Zero in Settings before using the engine.')
    if (!this.isConnectedTo(config, size)) {
      await this.connectInternal(config, size)
      if (this.status.status !== 'ready') throw new Error(this.status.message)
    }
  }

  private async connectInternal(config: EngineConfig, size: number) {
    try {
      if (this.isConnectedTo(config, size)) {
        if (this.client?.isAnalyzing) await this.client.interruptAnalysis()
        this.setStatus('ready', `Ready · ${this.name ?? 'Leela Zero'}`)
        return this.status
      }
      const executablePath = this.executablePathFor(config, size)
      const networkPath = this.networkPathFor(config, size)
      await this.disconnectInternal(false)
      await this.validateConfig(executablePath, networkPath)
      this.setStatus('starting', `Loading ${size}x${size} network…`)

      const args = ['--gtp', '--noponder', '-w', networkPath]
      if (config.useCpuOnly) args.push('--cpu-only')
      if (config.defaultVisits > 0) args.push('--visits', String(config.defaultVisits))
      const child = spawn(executablePath, args, { stdio: 'pipe' })
      this.child = child
      this.client = new GtpClient(child)
      this.config = { ...config }
      this.activeNetworkPath = networkPath
      child.once('exit', (code, signal) => {
        if (this.child !== child) return
        this.child = undefined
        this.client = undefined
        this.config = undefined
        this.activeNetworkPath = undefined
        this.analysisAvailable = false
        this.setStatus('error', `Leela Zero stopped${code === null ? ` (${signal ?? 'unknown signal'})` : ` with code ${code}`}.`)
      })

      this.name = await this.client.command('name', 180_000)
      this.version = await this.client.command('version')
      const protocol = await this.client.command('protocol_version')
      if (protocol.trim() !== '2') throw new Error(`Leela Zero reported unsupported GTP protocol ${protocol || 'unknown'}.`)
      const commands = await this.client.command('list_commands')
      this.analysisAvailable = commands.split(/\s+/).includes('lz-analyze')
      this.setStatus('ready', `Ready · ${this.name || 'Leela Zero'} · ${size}x${size}`)
    } catch (error) {
      await this.disconnectInternal(false)
      this.setStatus('error', messageFor(error))
    }
    return this.status
  }

  private async synchronize(position: EnginePositionRequest, thinkTimeMs: number) {
    const client = await this.readyClient()
    await client.command(`boardsize ${position.size}`)
    await client.command('clear_board')
    await client.command(`komi ${position.komi}`)
    const seconds = Math.max(1, Math.ceil(thinkTimeMs / 1000))
    await client.command(`time_settings 0 ${seconds} 1`)
    for (const move of position.moves) {
      await client.command(`play ${move.player} ${move.move}`)
    }
  }

  private networkPathFor(config: EngineConfig, size: number) {
    const networkPath = size === 19 ? config.networkPath : size === 9 ? config.networkPath9 : ''
    if (!networkPath.trim()) {
      if (size === 13) throw new Error('Leela Zero needs a dedicated 13x13 network. Local 13x13 play remains available.')
      throw new Error(`Choose a ${size}x${size} network in Settings before using the engine.`)
    }
    return networkPath
  }

  private executablePathFor(config: EngineConfig, size: number) {
    const executablePath = size === 19 ? config.executablePath : size === 9 ? config.executablePath9 : ''
    if (!executablePath.trim()) {
      if (size === 13) throw new Error('Leela Zero needs a dedicated 13x13 executable and network. Local 13x13 play remains available.')
      throw new Error(`Choose a ${size}x${size} Leela Zero executable in Settings before using the engine.`)
    }
    return executablePath
  }

  private async validateConfig(executablePath: string, networkPath: string) {
    if (!existsSync(executablePath)) throw new Error('The selected Leela Zero executable could not be found.')
    if (!existsSync(networkPath)) throw new Error('The selected network file could not be found.')
    await fs.access(executablePath, constants.X_OK)
    await fs.access(networkPath, constants.R_OK)
  }

  private isConnectedTo(config: EngineConfig, size: number) {
    const executablePath = this.executablePathFor(config, size)
    const networkPath = this.networkPathFor(config, size)
    return Boolean(this.client && this.config
      && this.executablePathFor(this.config, size) === executablePath
      && this.activeNetworkPath === networkPath
      && this.config.defaultVisits === config.defaultVisits
      && this.config.useCpuOnly === config.useCpuOnly)
  }

  private async disconnectInternal(updateStatus: boolean) {
    const client = this.client
    this.client = undefined
    this.child = undefined
    this.config = undefined
    this.activeNetworkPath = undefined
    this.name = undefined
    this.version = undefined
    this.analysisAvailable = false

    if (client) {
      try {
        if (client.isAnalyzing) await client.interruptAnalysis()
        await client.command('quit', 2500)
      } catch {
        // Process termination below is the fallback for engines that do not answer quit.
      }
      client.close()
    }
    if (updateStatus) this.setStatus('not-configured', 'Engine disconnected.')
  }

  private setStatus(status: EngineStatusSnapshot['status'], message: string) {
    this.status = { status, message, name: this.name, version: this.version, analysisAvailable: this.analysisAvailable }
    this.statusListeners.forEach((listener) => listener(this.status))
  }

  private emitAnalysis(update: AnalysisUpdate) {
    this.analysisListeners.forEach((listener) => listener(update))
  }
}

function messageFor(error: unknown) {
  if (error instanceof Error) return error.message
  return 'Could not communicate with Leela Zero.'
}
