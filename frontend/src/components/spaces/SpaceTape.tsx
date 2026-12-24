import { tapeRatio } from '../../lib/format.ts'

function SpaceTape({ settled, total }: { settled: number; total: number }) {
  return (
    <span className="space-tape" aria-hidden="true">
      <span style={{ width: `${tapeRatio(settled, total) * 100}%` }} />
    </span>
  )
}

export default SpaceTape
