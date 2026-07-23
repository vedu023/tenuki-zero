import type { ChildProcessWithoutNullStreams } from 'node:child_process'

type PendingCommand = {
  resolve: (value: string) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

type ActiveAnalysis = {
  headerReceived: boolean
  resolve: () => void
  reject: (error: Error) => void
  onLine: (line: string) => void
}

export class GtpClient {
  private lineBuffer = ''
  private responseLines: string[] = []
  private pending?: PendingCommand
  private analysis?: ActiveAnalysis
  private closed = false

  constructor(private readonly process: ChildProcessWithoutNullStreams) {
    process.stdout.on('data', (chunk: Buffer) => this.onData(chunk.toString()))
    process.on('error', (error) => this.failAll(error))
    process.on('exit', (code, signal) => this.failAll(new Error(`Leela Zero exited${code === null ? ` (${signal ?? 'unknown signal'})` : ` with code ${code}`}.`)))
  }

  get isAnalyzing() {
    return Boolean(this.analysis)
  }

  command(value: string, timeoutMs = 20_000) {
    if (this.closed) return Promise.reject(new Error('The engine process is closed.'))
    if (this.pending) return Promise.reject(new Error(`Cannot send "${value}" while another GTP command is pending.`))

    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending) return
        this.pending = undefined
        reject(new Error(`Timed out waiting for GTP response to "${value}".`))
      }, timeoutMs)
      this.pending = { resolve, reject, timer }
      this.process.stdin.write(`${value}\n`)
    })
  }

  startAnalysis(value: string, onLine: (line: string) => void, timeoutMs = 20_000) {
    if (this.closed) return Promise.reject(new Error('The engine process is closed.'))
    if (this.analysis || this.pending) return Promise.reject(new Error('The engine is busy.'))

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.analysis) return
        this.analysis = undefined
        reject(new Error('Timed out starting engine analysis.'))
      }, timeoutMs)
      this.analysis = {
        headerReceived: false,
        onLine,
        resolve: () => { clearTimeout(timer); resolve() },
        reject: (error) => { clearTimeout(timer); reject(error) },
      }
      this.process.stdin.write(`${value}\n`)
    })
  }

  async interruptAnalysis() {
    if (!this.analysis) return
    // Leela Zero ends lz-analyze when it sees its next GTP input. `name` is harmless and supported by GTP 2.
    await this.command('name', 20_000)
  }

  close() {
    this.closed = true
    this.process.stdin.end()
    this.process.kill()
  }

  private onData(chunk: string) {
    this.lineBuffer += chunk.replace(/\r/g, '')
    let lineEnd = this.lineBuffer.indexOf('\n')
    while (lineEnd !== -1) {
      const line = this.lineBuffer.slice(0, lineEnd)
      this.lineBuffer = this.lineBuffer.slice(lineEnd + 1)
      this.onLine(line)
      lineEnd = this.lineBuffer.indexOf('\n')
    }
  }

  private onLine(line: string) {
    if (this.analysis) {
      const analysis = this.analysis
      if (!analysis.headerReceived) {
        if (line.startsWith('=')) {
          analysis.headerReceived = true
          analysis.resolve()
        } else if (line.startsWith('?')) {
          this.analysis = undefined
          analysis.reject(new Error(line.replace(/^\?\s*/, '') || 'Engine rejected lz-analyze.'))
        }
        return
      }

      if (line === '') {
        this.analysis = undefined
        return
      }
      analysis.onLine(line)
      return
    }

    this.responseLines.push(line)
    if (line !== '') return
    const response = this.responseLines.slice(0, -1).join('\n')
    this.responseLines = []
    this.resolveCommand(response)
  }

  private resolveCommand(response: string) {
    const pending = this.pending
    if (!pending) return
    this.pending = undefined
    clearTimeout(pending.timer)

    if (response.startsWith('=')) {
      pending.resolve(response.slice(1).trim())
      return
    }
    pending.reject(new Error(response.replace(/^\?\s*/, '').trim() || 'GTP command failed.'))
  }

  private failAll(error: Error) {
    if (this.closed) return
    this.closed = true
    if (this.pending) {
      clearTimeout(this.pending.timer)
      this.pending.reject(error)
      this.pending = undefined
    }
    if (this.analysis) {
      this.analysis.reject(error)
      this.analysis = undefined
    }
  }
}
