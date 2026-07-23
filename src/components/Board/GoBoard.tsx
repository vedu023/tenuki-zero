import { useRef, useState } from 'react'
import { pointLabel, type Position } from '../../features/game/game'

interface GoBoardProps {
  size: number
  position: Position
  previewPoint?: number
  disabled?: boolean
  onPlay: (point: number) => void
}

const boardExtent = 1000
const margin = 82

export function GoBoard({ size, position, previewPoint, disabled = false, onPlay }: GoBoardProps) {
  const svg = useRef<SVGSVGElement>(null)
  const [hoveredPoint, setHoveredPoint] = useState<number | undefined>()
  const spacing = (boardExtent - margin * 2) / (size - 1)
  const lastPoint = position.lastMove?.point
  const starPoints = starPointIndexes(size)
  const markerPoint = previewPoint ?? (hoveredPoint !== undefined && !position.board[hoveredPoint] ? hoveredPoint : undefined)

  function resolvePoint(clientX: number, clientY: number) {
    const rect = svg.current?.getBoundingClientRect()
    if (!rect) return undefined
    const x = ((clientX - rect.left) / rect.width) * boardExtent
    const y = ((clientY - rect.top) / rect.height) * boardExtent
    const column = Math.round((x - margin) / spacing)
    const row = Math.round((y - margin) / spacing)
    if (column < 0 || row < 0 || column >= size || row >= size) return undefined
    const lineX = margin + column * spacing
    const lineY = margin + row * spacing
    if (Math.hypot(x - lineX, y - lineY) > spacing * 0.54) return undefined
    return row * size + column
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    setHoveredPoint(resolvePoint(event.clientX, event.clientY))
  }

  function handleClick(event: React.MouseEvent<SVGSVGElement>) {
    if (disabled) return
    const point = resolvePoint(event.clientX, event.clientY)
    if (point !== undefined) onPlay(point)
  }

  return (
    <div className="board-shell">
      <div className="board-frame">
        <svg
          ref={svg}
          className={`go-board ${disabled ? 'go-board-disabled' : ''}`}
          viewBox={`0 0 ${boardExtent} ${boardExtent}`}
          role="application"
          aria-label={`${size} by ${size} Go board. ${position.currentPlayer} to play.`}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoveredPoint(undefined)}
          onClick={handleClick}
        >
          <rect x="24" y="24" width="952" height="952" rx="13" className="board-wood" />
          <rect x="42" y="42" width="916" height="916" rx="5" className="board-inner" />
          {Array.from({ length: size }, (_, index) => {
            const positionOnLine = margin + index * spacing
            return (
              <g key={index}>
                <line x1={margin} x2={boardExtent - margin} y1={positionOnLine} y2={positionOnLine} className="grid-line" />
                <line x1={positionOnLine} x2={positionOnLine} y1={margin} y2={boardExtent - margin} className="grid-line" />
              </g>
            )
          })}
          {starPoints.map((point) => {
            const { x, y } = coordinates(point, size, spacing)
            return <circle key={point} cx={x} cy={y} r={size === 9 ? 8 : 6.5} className="star-point" />
          })}
          {position.board.map((stone, point) => {
            if (!stone) return null
            const { x, y } = coordinates(point, size, spacing)
            const isLast = point === lastPoint
            return (
              <g key={point} className="stone-group">
                <circle cx={x + 4} cy={y + 5} r={spacing * 0.45} className="stone-shadow" />
                <circle cx={x} cy={y} r={spacing * 0.45} className={`stone stone-${stone}`} />
                {isLast && <circle cx={x} cy={y} r={spacing * 0.105} className={`last-move last-move-${stone}`} />}
              </g>
            )
          })}
          {markerPoint !== undefined && !position.board[markerPoint] && (() => {
            const { x, y } = coordinates(markerPoint, size, spacing)
            const isPreview = previewPoint !== undefined
            return (
              <g className={isPreview ? 'candidate-marker candidate-marker-active' : 'candidate-marker'}>
                <circle cx={x} cy={y} r={spacing * 0.28} />
                {isPreview && <text x={x} y={y + 7} textAnchor="middle">1</text>}
              </g>
            )
          })()}
          {axisLabels(size).map((label, index) => {
            const positionOnLine = margin + index * spacing
            return (
              <g key={label} className="axis-label">
                <text x={positionOnLine} y="52" textAnchor="middle">{label}</text>
                <text x={positionOnLine} y="966" textAnchor="middle">{label}</text>
                <text x="54" y={positionOnLine + 4} textAnchor="middle">{size - index}</text>
                <text x="946" y={positionOnLine + 4} textAnchor="middle">{size - index}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="board-coordinate" aria-live="polite">{hoveredPoint !== undefined ? pointLabel(hoveredPoint, size) : ' '}</div>
    </div>
  )
}

function coordinates(point: number, size: number, spacing: number) {
  return {
    x: margin + (point % size) * spacing,
    y: margin + Math.floor(point / size) * spacing,
  }
}

function axisLabels(size: number) {
  return 'ABCDEFGHJKLMNOPQRST'.slice(0, size).split('')
}

function starPointIndexes(size: number) {
  const offset = size === 9 ? 2 : 3
  const middle = Math.floor(size / 2)
  const far = size - offset - 1
  const rows = size === 13 ? [offset, far] : [offset, middle, far]
  const points = rows.flatMap((row) => rows.map((column) => row * size + column))
  if (size === 13) points.push(middle * size + middle)
  return points
}
