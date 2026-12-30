import { filledPercent, formatMoney, tapeRatio } from '../lib/format.ts'

type Props = {
  total: number
  filled: number
  marks?: number[]
  label?: string
  totalShown?: boolean
}

function TapeMeasure({ total, filled, marks = [], label = '已收工程款', totalShown = true }: Props) {
  const ratio = tapeRatio(filled, total)
  const percent = filledPercent(filled, total)
  const description = `${label} ${formatMoney(filled)}，合約 ${formatMoney(total)}，${percent}%`
  return (
    <div className="tape">
      <div className="tape__track" role="img" aria-label={description}>
        <div className="tape__fill" style={{ width: `${ratio * 100}%` }} />
        <div className="tape__ticks" />
        {marks.map((mark, index) => (
          <span key={index} className="tape__mark" data-testid="tape-mark" style={{ left: `${tapeRatio(mark, total) * 100}%` }} />
        ))}
      </div>
      <div className="tape__legend" aria-hidden="true">
        <span>
          {label} <strong className="money">{formatMoney(filled)}</strong>
        </span>
        <span>
          {percent}%
          {totalShown && (
            <>
              ／合約 <span className="money">{formatMoney(total)}</span>
            </>
          )}
        </span>
      </div>
    </div>
  )
}

export default TapeMeasure
