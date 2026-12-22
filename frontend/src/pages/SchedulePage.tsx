import { useEffect, useLayoutEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Appointment, ScheduledCrew } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import AppointmentList from '../components/AppointmentList.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { uninsuredOnDay } from '../lib/crewInsurance.ts'
import { todayInTaipei } from '../lib/format.ts'
import { addDays, doneOnDay, formatDay, offCasesOnDay, scheduledCrewsOnDay, schedulePath } from '../lib/schedule.ts'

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
  const [assignments, setAssignments] = useState<ScheduledCrew[] | null>(null)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [error, setError] = useState('')
  const to = addDays(from, spanDays - 1)

  useLayoutEffect(() => {
    window.history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)
    return () => {
      window.history.scrollRestoration = 'auto'
    }
  }, [])

  useEffect(() => {
    let current = true
    api
      .listSchedule(from, to)
      .then((result) => current && setAssignments(result))
      .catch((failure) => current && setError(errorMessage(failure)))
    api
      .listAppointments(from, to)
      .then((result) => current && setAppointments(result))
      .catch(() => current && setAppointments([]))
    return () => {
      current = false
    }
  }, [from, to])

  const days = Array.from({ length: spanDays }, (_, index) => addDays(from, index))
    .map((day) => ({
      day,
      crews: scheduledCrewsOnDay(assignments ?? [], day),
      offCases: offCasesOnDay(assignments ?? [], day),
      visits: appointments.filter((a) => a.startsOn === day),
    }))
    .filter((entry) => entry.day === today || entry.crews.length > 0 || entry.visits.length > 0 || entry.offCases)
  const nothingPlanned = days.every((entry) => entry.crews.length === 0 && entry.visits.length === 0 && !entry.offCases)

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
      {assignments && nothingPlanned && <p className="empty">這兩週沒有排工班。到案件的「工地 → 工班排程」安排進場日。</p>}
      {assignments && !nothingPlanned && days.map(({ day, crews, offCases, visits }) => (
        <section key={day} className="stack" aria-label={dayLabel(day, today)}>
          <h2 className="section-title">
            {dayLabel(day, today)} {crews.length > 0 && <span className="muted">{crews.length} 組</span>}
          </h2>
          {crews.length === 0 && visits.length === 0 && !offCases && <p className="muted">沒有排工班</p>}
          {visits.length > 0 && <AppointmentList appointments={visits} />}
          {offCases && <p className="muted">不能施工：{offCases}</p>}
          {crews.length > 0 && (
            <ul className="group">
              {crews.map((crew) => (
                <li key={crew.id} className="crew-row">
                  <Link className="group__link" to={schedulePath(crew.caseId, crew.id)}>
                    <span className="group__main">
                      <span className="group__title">
                        {crew.trade}
                        {crew.crewName && `・${crew.crewName}`}
                      </span>
                      <span className="muted">{crew.caseName}</span>
                      {doneOnDay(crew, day) && <span className="badge badge--confirmed crew-row__done">已完工</span>}
                      {crew.reschedule && <span className="text-danger">師傅要求改期</span>}
                      {uninsuredOnDay(crew, day) && <span className="text-danger">意外險已過期</span>}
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
          )}
        </section>
      ))}
      <AppNav />
    </main>
  )
}

export default SchedulePage
