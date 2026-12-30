import type { CrewDates } from '../../api/types.ts'
import { sameDates, shortRange } from '../../lib/crewDateChange.ts'
import DayRangeText from './DayRangeText.tsx'
import '../../styles/visit-dates.css'

type Props = { dates: CrewDates; before?: CrewDates | null; confirmable?: boolean }

function VisitDates({ dates, before, confirmable = false }: Props) {
  const current = <DayRangeText startsOn={dates.startsOn} endsOn={dates.endsOn} />
  if (!before) {
    return <p className="crew-hero__dates">{current}</p>
  }
  const back = sameDates(before, dates)
  return (
    <div className="visit-dates">
      <p className="visit-dates__before">
        <strong>{back ? '改回原本的日期' : '日期改了'}</strong>
        {!back && (
          <>
            {' '}
            <del>
              <span className="visually-hidden">原本 </span>
              {shortRange(before)}
            </del>
          </>
        )}
      </p>
      <p className="crew-hero__dates">
        <ins className="visit-dates__now">
          {!back && <span className="visually-hidden">改成 </span>}
          {current}
        </ins>
      </p>
      {confirmable && <p className="visit-dates__ask">請重新確認</p>}
    </div>
  )
}

export default VisitDates
