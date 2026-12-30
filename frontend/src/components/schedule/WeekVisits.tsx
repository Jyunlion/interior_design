import type { CrewWeekVisit } from '../../api/types.ts'
import { visitNote } from '../../lib/crewWeekSend.ts'
import { formatDayRange } from '../../lib/dateText.ts'
import TradeIcon from '../TradeIcon.tsx'

function WeekVisits({ visits }: { visits: CrewWeekVisit[] }) {
  return (
    <ul className="week-visits">
      {visits.map((visit) => {
        const note = visitNote(visit)
        const alert = visit.state === 'changed' || (visit.state === 'reschedule' && visits.length > 1)
        return (
          <li key={visit.id}>
            <span className="week-visits__days">{formatDayRange(visit.startsOn, visit.endsOn)}</span>
            <span className="week-visits__site">
              <TradeIcon trade={visit.trade} size="small" />
              {visit.caseName}・{visit.trade}
              {note && !alert && visit.state !== 'reschedule' && `（${note}）`}
            </span>
            {note && alert && <span className="week-visits__alert">{note}</span>}
          </li>
        )
      })}
    </ul>
  )
}

export default WeekVisits
