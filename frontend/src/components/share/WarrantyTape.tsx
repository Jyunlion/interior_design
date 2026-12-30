import type { Warranty } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { type WarrantyLine, type WarrantyStretch, warrantyLines, warrantyStretches } from '../../lib/warrantyTape.ts'
import TradeIcon from '../TradeIcon.tsx'
import '../../styles/warranty-tape.css'

type Props = { warranty: Warranty & { months: number; items: WarrantyLine[] } }

function lineLeft({ status, daysLeft }: Warranty): string {
  if (status === 'expired') {
    return '已到期'
  }
  return daysLeft === 0 ? '今天到期' : `還有 ${daysLeft} 天`
}

function Today({ at }: { at: number | null }) {
  if (at === null) {
    return null
  }
  return (
    <div className="warranty-tape__axis no-print" aria-hidden="true">
      <span className={`warranty-tape__today${at > 80 ? ' warranty-tape__today--late' : at < 20 ? ' warranty-tape__today--early' : ''}`} style={{ left: `${at}%` }}>
        今天
      </span>
    </div>
  )
}

function Track({ stretch: { length, used }, today }: { stretch: WarrantyStretch; today: number | null }) {
  return (
    <div className="warranty-tape__track" aria-hidden="true">
      <span className="warranty-tape__period" style={{ width: `${length}%` }}>
        <span className="warranty-tape__used" style={{ width: `${used}%` }} />
      </span>
      {today !== null && <span className="tape__mark no-print" style={{ left: `${today}%` }} />}
    </div>
  )
}

function WarrantyTape({ warranty }: Props) {
  const lines = warrantyLines(warranty)
  const { today, stretches } = warrantyStretches(lines.length > 0 ? lines : [warranty])
  if (lines.length === 0) {
    return (
      <div className="warranty-tape">
        <Today at={today} />
        <Track stretch={stretches[0]} today={today} />
        <dl className="warranty-tape__dates">
          <div>
            <dt>起算日</dt>
            <dd>{slashDate(warranty.startsOn)}</dd>
          </div>
          <div>
            <dt>保固到期日</dt>
            <dd>{slashDate(warranty.endsOn)}</dd>
          </div>
          <div>
            <dt>保固期</dt>
            <dd>{warranty.months} 個月</dd>
          </div>
        </dl>
      </div>
    )
  }
  return (
    <div className="warranty-tape">
      <p>
        <span className="muted">起算日</span> {slashDate(warranty.startsOn)}
      </p>
      <Today at={today} />
      <ul className="warranty-tape__lines">
        {lines.map((line, index) => (
          <li key={line.trade} className={`warranty-tape__line warranty-tape__line--${line.status}`}>
            <span className="warranty-tape__trade">
              <TradeIcon trade={line.trade} size="small" />
              <span>
                {line.trade} {line.months} 個月
              </span>
            </span>
            <span className="warranty-tape__left no-print">{lineLeft(line)}</span>
            <Track stretch={stretches[index]} today={today} />
            <span className="warranty-tape__meta">
              到期日 {slashDate(line.endsOn)}
              {line.note && `・${line.note}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default WarrantyTape
