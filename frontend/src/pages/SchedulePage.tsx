import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CrewAssignment } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { addDays, crewsOnDay, formatDay } from '../lib/schedule.ts'

const spanDays = 14

function dayLabel(day: string, today: string): string {
  if (day === today) {
    return `今天 ${formatDay(day)}`
  }
  if (day === addDays(today, 1)) {
    return `明天 ${formatDay(day)}`
  }
  return formatDay(day)
}

function SchedulePage() {
  const today = todayInTaipei()
  const [from, setFrom] = useState(today)
  const [assignments, setAssignments] = useState<CrewAssignment[] | null>(null)
  const [error, setError] = useState('')
  const to = addDays(from, spanDays - 1)

  useEffect(() => {
    let current = true
    api
      .listSchedule(from, to)
      .then((result) => current && setAssignments(result))
      .catch((failure) => current && setError(errorMessage(failure)))
    return () => {
      current = false
    }
  }, [from, to])

  const days = Array.from({ length: spanDays }, (_, index) => addDays(from, index))
    .map((day) => ({ day, crews: crewsOnDay(assignments ?? [], day) }))
    .filter((entry) => entry.crews.length > 0)

  return (
    <main className="page page--with-bar">
      <PageHeader
        title="工班行程"
        backTo="/"
        actions={
          <Link className="button button--quiet button--small" to="/crews">
            師傅通訊錄
          </Link>
        }
      />
      <ErrorText message={error} />
      <div className="row">
        <button type="button" className="button button--secondary button--small" onClick={() => setFrom(addDays(from, -spanDays))}>
          ‹ 前兩週
        </button>
        <span className="muted">
          {formatDay(from)}～{formatDay(to)}
        </span>
        <button type="button" className="button button--secondary button--small" onClick={() => setFrom(addDays(from, spanDays))}>
          後兩週 ›
        </button>
      </div>
      {assignments && days.length === 0 && <p className="empty">這兩週沒有排工班。到案件的「工地 → 工班排程」安排進場日。</p>}
      {days.map(({ day, crews }) => (
        <section key={day} className="stack" aria-label={dayLabel(day, today)}>
          <h2 className="section-title">
            {dayLabel(day, today)} <span className="muted">{crews.length} 組</span>
          </h2>
          <ul className="group">
            {crews.map((crew) => (
              <li key={crew.id} className="crew-row">
                <Link className="group__link" to={`/cases/${crew.caseId}?tab=schedule`}>
                  <span className="group__main">
                    <span className="group__title">
                      {crew.trade}
                      {crew.crewName && `・${crew.crewName}`}
                    </span>
                    <span className="muted">{crew.caseName}</span>
                    {crew.reschedule && <span className="text-danger">師傅要求改期</span>}
                  </span>
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
                {crew.crewPhone && (
                  <span className="crew-row__actions">
                    <a
                      className="button button--secondary button--small"
                      href={`tel:${crew.crewPhone.replace(/[^\d+]/g, '')}`}
                      aria-label={`撥打給${crew.crewName || crew.trade}`}
                    >
                      撥打
                    </a>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <AppNav />
    </main>
  )
}

export default SchedulePage
