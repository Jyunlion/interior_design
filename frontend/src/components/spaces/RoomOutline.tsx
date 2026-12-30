import { fittingScale, type OutlineBox, outlineEdge } from '../../lib/roomOutline.ts'
import '../../styles/room-outline.css'

type Props = { lengthCm: number; widthCm: number; box: OutlineBox; scale?: number; labelled?: boolean }

const lineGap = 13
const tick = 4
const textRoom = 30

function RoomOutline({ lengthCm, widthCm, box, scale: shared, labelled = false }: Props) {
  const left = labelled ? textRoom + lineGap : 0
  const top = labelled ? textRoom : 0
  const scale = shared ?? fittingScale({ lengthCm, widthCm }, { width: box.width - left, height: box.height - top })
  const width = lengthCm * scale
  const height = widthCm * scale
  const x = labelled ? left + outlineEdge : (box.width - width) / 2
  const y = labelled ? top + outlineEdge : (box.height - height) / 2
  const across = y - lineGap
  const down = x - lineGap
  return (
    <svg className="room-outline" viewBox={`0 0 ${box.width} ${box.height}`} aria-hidden="true" focusable="false">
      <rect x={x} y={y} width={width} height={height} />
      {labelled && (
        <>
          <path d={`M${x} ${across}h${width}M${x} ${across - tick}v${tick * 2}M${x + width} ${across - tick}v${tick * 2}M${down} ${y}v${height}M${down - tick} ${y}h${tick * 2}M${down - tick} ${y + height}h${tick * 2}`} />
          <text x={x + width / 2} y={across - 6} textAnchor="middle">
            {lengthCm}
          </text>
          <text x={down - 6} y={y + height / 2} dy="0.35em" textAnchor="end">
            {widthCm}
          </text>
        </>
      )}
    </svg>
  )
}

export default RoomOutline
