import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { GtpClient } from './gtpClient'
import { normalizeGtpMove, parseAnalysisLine } from './parser'

class FakeGtpProcess extends EventEmitter {
  stdin = new PassThrough()
  stdout = new PassThrough()
  private streaming = false

  constructor() {
    super()
    this.stdin.on('data', (chunk: Buffer) => {
      const command = chunk.toString().trim()
      if (command === 'name') this.stdout.write(`${this.streaming ? '\n' : ''}= Fake Leela\n\n`)
      if (command.startsWith('lz-analyze')) {
        this.streaming = true
        this.stdout.write('=\ninfo move D4 visits 321 winrate 5620 prior 1430 lcb 5210 order 0 pv D4 Q16\n')
      }
    })
  }

  kill() {
    this.emit('exit', 0, null)
    return true
  }
}

test('normalizes Leela Zero analysis output', () => {
  const candidates = parseAnalysisLine('info move D4 visits 321 winrate 5620 prior 1430 lcb 5210 order 0 pv D4 Q16 info move Q16 visits 122 winrate 5388 prior 1000 lcb 4900 order 1 pv Q16 D4')
  assert.deepEqual(candidates, [
    { move: 'D4', visits: 321, winrate: 56.2, policy: 14.3, pv: ['D4', 'Q16'] },
    { move: 'Q16', visits: 122, winrate: 53.88, policy: 10, pv: ['Q16', 'D4'] },
  ])
  assert.equal(normalizeGtpMove('d4\n'), 'D4')
  assert.equal(normalizeGtpMove('pass'), 'PASS')
})

test('keeps lz-analyze streaming separate from standard GTP replies', async () => {
  const process = new FakeGtpProcess() as unknown as ChildProcessWithoutNullStreams
  const client = new GtpClient(process)
  const lines: string[] = []

  await client.startAnalysis('lz-analyze black interval 100', (line) => lines.push(line))
  assert.equal(client.isAnalyzing, true)
  assert.equal(lines.length, 1)

  const name = await client.interruptAnalysis()
  assert.equal(name, undefined)
  assert.equal(client.isAnalyzing, false)
})
