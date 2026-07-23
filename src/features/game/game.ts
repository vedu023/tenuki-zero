export type Stone = 'black' | 'white'
export type Board = Array<Stone | null>

export interface Move {
  number: number
  player: Stone
  point: number | null
  captures: number
}

export interface Position {
  board: Board
  currentPlayer: Stone
  captures: Record<Stone, number>
  consecutivePasses: number
  lastMove?: Move
}

export interface Game {
  size: number
  komi: number
  timeline: Position[]
  cursor: number
  result?: string
}

const opponent = (player: Stone): Stone => (player === 'black' ? 'white' : 'black')

export function createGame(size = 19, komi = 7.5): Game {
  return {
    size,
    komi,
    cursor: 0,
    timeline: [{
      board: Array<Stone | null>(size * size).fill(null),
      currentPlayer: 'black',
      captures: { black: 0, white: 0 },
      consecutivePasses: 0,
    }],
  }
}

export function currentPosition(game: Game) {
  return game.timeline[game.cursor]
}

export function movesFor(game: Game) {
  return game.timeline.slice(1, game.cursor + 1).flatMap((position) => position.lastMove ? [position.lastMove] : [])
}

export function canUndo(game: Game) {
  return game.cursor > 0
}

export function canRedo(game: Game) {
  return game.cursor < game.timeline.length - 1
}

export function goToMove(game: Game, cursor: number): Game {
  return { ...game, cursor: Math.max(0, Math.min(cursor, game.timeline.length - 1)) }
}

export function playMove(game: Game, point: number | null): { game?: Game; error?: string } {
  const position = currentPosition(game)
  if (game.result) return { error: 'This game has already ended.' }
  if (position.consecutivePasses >= 2) return { error: 'The game has ended after two passes.' }

  const board = [...position.board]
  const player = position.currentPlayer
  let captures = 0

  if (point !== null) {
    if (board[point]) return { error: 'That intersection is already occupied.' }
    board[point] = player

    for (const neighbor of neighbors(point, game.size)) {
      if (board[neighbor] !== opponent(player)) continue
      const group = getGroup(board, neighbor, game.size)
      if (group.liberties.size !== 0) continue
      group.stones.forEach((stone) => { board[stone] = null })
      captures += group.stones.size
    }

    if (getGroup(board, point, game.size).liberties.size === 0) {
      return { error: 'A move needs at least one liberty.' }
    }

    const previous = game.timeline[game.cursor - 1]
    if (previous && boardsEqual(board, previous.board)) {
      return { error: 'That move repeats the previous position.' }
    }
  }

  const next: Position = {
    board,
    currentPlayer: opponent(player),
    captures: { ...position.captures, [player]: position.captures[player] + captures },
    consecutivePasses: point === null ? position.consecutivePasses + 1 : 0,
    lastMove: { number: game.cursor + 1, player, point, captures },
  }

  return {
    game: {
      ...game,
      cursor: game.cursor + 1,
      timeline: [...game.timeline.slice(0, game.cursor + 1), next],
    },
  }
}

export function resignGame(game: Game): Game {
  const winner = currentPosition(game).currentPlayer === 'black' ? 'W' : 'B'
  return { ...game, result: `${winner}+R` }
}

function neighbors(point: number, size: number) {
  const row = Math.floor(point / size)
  const column = point % size
  return [
    row > 0 ? point - size : null,
    row < size - 1 ? point + size : null,
    column > 0 ? point - 1 : null,
    column < size - 1 ? point + 1 : null,
  ].filter((value): value is number => value !== null)
}

function getGroup(board: Board, start: number, size: number) {
  const color = board[start]
  const stones = new Set<number>()
  const liberties = new Set<number>()
  const queue = [start]

  while (queue.length) {
    const point = queue.pop()
    if (point === undefined || stones.has(point)) continue
    stones.add(point)
    for (const neighbor of neighbors(point, size)) {
      if (board[neighbor] === null) liberties.add(neighbor)
      else if (board[neighbor] === color && !stones.has(neighbor)) queue.push(neighbor)
    }
  }

  return { stones, liberties }
}

function boardsEqual(left: Board, right: Board) {
  return left.length === right.length && left.every((stone, index) => stone === right[index])
}

export function pointLabel(point: number | null, size: number) {
  if (point === null) return 'Pass'
  const column = point % size
  const row = Math.floor(point / size)
  const letters = 'ABCDEFGHJKLMNOPQRST'
  return `${letters[column]}${size - row}`
}

export function pointFromGtp(value: string, size: number) {
  const move = value.trim().toUpperCase()
  if (move === 'PASS') return null
  if (move === 'RESIGN') return undefined
  const column = 'ABCDEFGHJKLMNOPQRST'.indexOf(move[0] ?? '')
  const rowNumber = Number(move.slice(1))
  const row = size - rowNumber
  if (column < 0 || !Number.isInteger(rowNumber) || row < 0 || row >= size || column >= size) return undefined
  return row * size + column
}

export function sgfPoint(point: number | null, size: number) {
  if (point === null) return ''
  const column = point % size
  const row = Math.floor(point / size)
  return `${String.fromCharCode(97 + column)}${String.fromCharCode(97 + row)}`
}

export function pointFromSgf(value: string, size: number) {
  if (!value) return null
  const column = value.charCodeAt(0) - 97
  const row = value.charCodeAt(1) - 97
  if (column < 0 || row < 0 || column >= size || row >= size) return undefined
  return row * size + column
}
