import type { CandidateMove } from './types'

export function parseAnalysisLine(line: string): CandidateMove[] {
  const matches = line.matchAll(/(?:^|\s)info move\s+(\S+)\s+visits\s+(\d+)\s+winrate\s+(\d+)\s+prior\s+(\d+)(?:\s+lcb\s+\d+)?(?:\s+order\s+\d+)?\s+pv\s+(.+?)(?=\s+info move\s+|$)/g)
  const candidates: CandidateMove[] = []

  for (const match of matches) {
    candidates.push({
      move: match[1].toUpperCase(),
      visits: Number(match[2]),
      winrate: Number(match[3]) / 100,
      policy: Number(match[4]) / 100,
      pv: match[5].trim().split(/\s+/).map((move) => move.toUpperCase()),
    })
  }

  return candidates
}

export function normalizeGtpMove(value: string) {
  const move = value.trim().split(/\s+/)[0]?.toUpperCase()
  if (!move || move === 'PASS' || move === 'RESIGN') return move || 'PASS'
  if (!/^[A-HJ-T]\d{1,2}$/.test(move)) throw new Error(`Engine returned an invalid move: ${value}`)
  return move
}
