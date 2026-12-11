import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { CrewAssignment } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { addDays, crewMessage } from '../lib/schedule.ts'
import { lineShareUrl } from '../lib/share.ts'

function UpcomingCrews() {
  const [assignments, setAssignments] = useState<CrewAssignment[]>([])
  const today = todayInTaipei()
  const tomorrow = addDays(today, 1)

  useEffect(() => {
    api
      .listSchedule(today, tomorrow)
      .then(setAssignments)
      .catch(() => setAssignments([]))
  }, [today, tomorrow])

  const calendarLink = (
    <Link className="button button--quiet button--small" to="/schedule">
      看兩週工班行程 ›
    </Link>
  )
  if (assignments.length === 0) {
    return calendarLink
  }
  const onSite = (day: string) => assignments.filter((a) => a.startsOn <= day && a.endsOn >= day)
  const days = [
    { label: '今天', list: onSite(today) },
    { label: '明天', list: onSite(tomorrow) },
  ].filter((day) => day.list.length > 0)

  return (
    <section className="stack" aria-label="近兩天進場的工班">
      {days.map((day) => (
        <div key={day.label} className="stack">
          <h2 className="section-title">
            {day.label}進場 <span className="muted">{day.list.length} 組</span>
          </h2>
          <ul className="group">
            {day.list.map((assignment) => (
              <li key={assignment.id} className="crew-row">
                <Link className="group__link" to={`/cases/${assignment.caseId}?tab=schedule`}>
                  <span className="group__main">
                    <span className="group__title">
                      {assignment.trade}
                      {assignment.crewName && `・${assignment.crewName}`}
                    </span>
                    <span className="muted">
                      {assignment.caseName}
                      {assignment.confirmedAt && '・師傅已確認'}
                    </span>
                    {assignment.reschedule && <span className="text-danger">師傅要求改期，請到排程處理</span>}
                  </span>
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
                <span className="crew-row__actions">
                  {day.label === '明天' && (
                    <a
                      className="button button--line button--small"
                      href={lineShareUrl(crewMessage(assignment))}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`用 LINE 提醒${assignment.crewName || assignment.trade}明天進場`}
                    >
                      提醒
                    </a>
                  )}
                  {assignment.crewPhone && (
                    <a
                      className="button button--secondary button--small"
                      href={`tel:${assignment.crewPhone.replace(/[^\d+]/g, '')}`}
                      aria-label={`撥打給${assignment.crewName || assignment.trade}`}
                    >
                      撥打
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {calendarLink}
    </section>
  )
}

export default UpcomingCrews
