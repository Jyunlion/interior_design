import type { TapeCut as Cut } from '../../lib/quoteBook.ts'

function TapeCut({ cut: { start, length } }: { cut: Cut }) {
  return (
    <div className="tape__track tape-cut" aria-hidden="true">
      <div className="tape__fill" style={{ left: `${start * 100}%`, width: `${length * 100}%` }} />
      <div className="tape__ticks" />
    </div>
  )
}

export default TapeCut
