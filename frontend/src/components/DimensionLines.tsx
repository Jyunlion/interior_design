import type { DimensionLine } from '../api/types.ts'
import { type Box, drawnLines, type Point, type Size } from '../lib/dimensionLines.ts'
import '../styles/dimension-lines.css'

type Props = { lines: DimensionLine[]; box: Box; frame: Size; selected?: string }

const pathOf = ([from, to]: [Point, Point]) => `M${from.x} ${from.y}L${to.x} ${to.y}`

function DimensionLines({ lines, box, frame, selected }: Props) {
  const drawn = drawnLines(lines, box, frame)
  const size = frame.width < 220 ? ' dimension-lines--small' : ''
  return (
    <span className={`dimension-lines${size}`} aria-hidden="true">
      <svg width={frame.width} height={frame.height}>
        {drawn.map(({ id, from, to, ticks }) => {
          const path = [pathOf([from, to]), ...ticks.map(pathOf)].join('')
          return (
            <g key={id} className={id === selected ? 'dimension-line dimension-line--selected' : 'dimension-line'}>
              <path className="dimension-line__edge" d={path} />
              <path d={path} />
            </g>
          )
        })}
      </svg>
      {drawn.map(
        ({ id, tag }) =>
          tag && (
            <span key={id} className={id === selected ? 'dimension-tag dimension-tag--selected' : 'dimension-tag'} style={{ left: tag.at.x, top: tag.at.y }}>
              {tag.text}
            </span>
          ),
      )}
    </span>
  )
}

export default DimensionLines
