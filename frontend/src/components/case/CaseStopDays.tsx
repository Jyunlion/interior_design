import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client.ts'
import type { CrewAssignment, StopDays, WorkCalendar } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { laborReportsOn, laborReportsText, stopAdjustment, stopReasonLabel, stopSplitText, stopSummary } from '../../lib/stopDays.ts'

const noStops: StopDays = { days: [], lastChangeOn: '' }

function CaseStopDays({ caseId, finishOn, calendar }: { caseId: number; finishOn: string; calendar?: WorkCalendar }) {
  const [stops, setStops] = useState<StopDays>(noStops)
  const [schedule, setSchedule] = useState<CrewAssignment[]>([])

  useEffect(() => {
    api
      .listStopDays(caseId)
      .then((loaded) => setStops({ days: loaded.days ?? [], lastChangeOn: loaded.lastChangeOn }))
      .catch(() => setStops(noStops))
    api
      .listCaseSchedule(caseId)
      .then(setSchedule)
      .catch(() => setSchedule([]))
  }, [caseId, finishOn])

  if (stops.days.length === 0) {
    return null
  }
  const split = stopSplitText(stops)
  const adjustment = stopAdjustment(stops, finishOn, calendar)
  return (
    <div className="stack">
      <details className="stack">
        <summary>{stopSummary(stops.days)}</summary>
        <ul className="group">
          {[...stops.days].reverse().map((day) => {
            const labor = laborReportsOn(schedule, day.date)
            return (
              <li key={day.date} className="group__item row">
                <span>
                  {formatPlanDay(day.date)}
                  {stops.lastChangeOn && day.date > stops.lastChangeOn && (
                    <>
                      {' '}
                      <span className="badge">新增</span>
                    </>
                  )}
                </span>
                <span className="muted">
                  {stopReasonLabel(day.reason)}
                  {labor.length > 0 && (
                    <>
                      {' '}
                      <span className="badge badge--warning">{laborReportsText(labor)}出工</span>
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </details>
      {split && <p className="hint">{split}</p>}
      {adjustment && (
        <Link className="button button--secondary button--small" to={`/cases/${caseId}/edit?adjust=stops`}>
          依停工調整完工日（延 {adjustment.days} 天）
        </Link>
      )}
    </div>
  )
}

export default CaseStopDays
