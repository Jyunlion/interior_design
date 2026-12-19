import { useEffect, useState } from 'react'
import { api } from '../../api/client.ts'
import type { StopDay } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { stopReasonLabel, stopSummary } from '../../lib/stopDays.ts'

function CaseStopDays({ caseId, finishOn }: { caseId: number; finishOn: string }) {
  const [days, setDays] = useState<StopDay[]>([])

  useEffect(() => {
    api
      .listStopDays(caseId)
      .then((stops) => setDays(stops.days ?? []))
      .catch(() => setDays([]))
  }, [caseId, finishOn])

  if (days.length === 0) {
    return null
  }
  return (
    <details className="stack">
      <summary>{stopSummary(days)}</summary>
      <ul className="group">
        {[...days].reverse().map((day) => (
          <li key={day.date} className="group__item row">
            <span>{formatPlanDay(day.date)}</span>
            <span className="muted">{stopReasonLabel(day.reason)}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

export default CaseStopDays
