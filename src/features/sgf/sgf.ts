import { createGame, playMove, pointFromSgf, sgfPoint, type Game, type Stone } from '../game/game'

function escapeValue(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\]/g, '\\]')
}

export function serializeSgf(game: Game, note: string) {
  const nodes = game.timeline.slice(1, game.cursor + 1).flatMap((position) => {
    const move = position.lastMove
    if (!move) return []
    const color = move.player === 'black' ? 'B' : 'W'
    return [`;${color}[${sgfPoint(move.point, game.size)}]`]
  })
  const noteProperty = note.trim() ? `C[${escapeValue(note.trim())}]` : ''
  const resultProperty = game.result ? `RE[${escapeValue(game.result)}]` : ''
  return `(;GM[1]FF[4]CA[UTF-8]AP[Tenuki:0.1]SZ[${game.size}]KM[${game.komi}]${resultProperty}${noteProperty}${nodes.join('')})\n`
}

export function parseSgf(source: string): { game: Game; note: string } {
  const size = Number(source.match(/SZ\[(\d+)\]/)?.[1] ?? 19)
  if (![9, 13, 19].includes(size)) throw new Error('This build supports 9x9, 13x13, and 19x19 SGF boards.')
  const komi = Number(source.match(/KM\[([\d.]+)\]/)?.[1] ?? 7.5)
  const rootNode = source.match(/^\s*\(;([^;()]*)/s)?.[1] ?? ''
  const note = rootNode.match(/C\[([\s\S]*?)(?<!\\)\]/)?.[1]?.replace(/\\\]/g, ']').replace(/\\\\/g, '\\') ?? ''
  let game = createGame(size, Number.isFinite(komi) ? komi : 7.5)
  const moves = mainLine(source).matchAll(/;\s*([BW])\[([a-z]{0,2})\]/gi)

  for (const match of moves) {
    const player = match[1].toLowerCase() === 'b' ? 'black' : 'white' as Stone
    const point = pointFromSgf(match[2], size)
    if (point === undefined) continue
    if (game.timeline[game.cursor].currentPlayer !== player) continue
    const result = playMove(game, point)
    if (result.game) game = result.game
  }

  const result = source.match(/RE\[([^\]]+)\]/)?.[1]
  return { game: result ? { ...game, result } : game, note }
}

function mainLine(source: string) {
  let depth = 0
  let output = ''
  for (const character of source) {
    if (character === '(') {
      depth += 1
      if (depth === 1) output += character
      continue
    }
    if (character === ')') {
      if (depth === 1) output += character
      depth -= 1
      continue
    }
    if (depth === 1) output += character
  }
  return output
}
