import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { CrewAssignment } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { materialOrdersPagePath } from '../lib/materialOrders.ts'
import { doneOnDay, offCasesOnDay, scheduledCrewsOnDay, schedulePath } from '../lib/schedule.ts'
import CrewPayQuickEdit from './CrewPayQuickEdit.tsx'

function UpcomingCrews() {
  const [listed, setListed] = useState<CrewAssignment[]>([])
  const today = todayInTaipei()
  const assignments = scheduledCrewsOnDay(listed, today)
  const offCases = offCasesOnDay(listed, today)

  useEffect(() => {
    api
      .listSchedule(today, today)
      .then(setListed)
      .catch(() => setListed([]))
  }, [today])

  function paySaved(saved: CrewAssignment) {
    setListed((current) => current.map((entry) => (entry.id === saved.id ? { ...entry, agreedPay: saved.agreedPay, dayRate: saved.dayRate } : entry)))
  }

  const calendarLink = (
    <div className="button-row">
      <Link className="button button--quiet button--small" to="/schedule">
        看兩週工班行程 ›
      </Link>
      <Link className="button button--quiet button--small" to={materialOrdersPagePath}>
        材料未到貨 ›
      </Link>
    </div>
  )
  const offNotice = offCases && <p className="muted">今天不能施工：{offCases}</p>
  if (assignments.length === 0) {
    return offNotice ? (
      <section className="stack" aria-label="今天不能施工的案件">
        {offNotice}
        {calendarLink}
      </section>
    ) : (
      calendarLink
    )
  }
  return (
    <section className="stack" aria-label="今天進場的工班">
      <h2 className="section-title">
        今天進場 <span className="muted">{assignments.length} 組</span>
      </h2>
      <ul className="group">
        {assignments.map((assignment) => (
          <li key={assignment.id} className="crew-row">
            <Link className="group__link" to={schedulePath(assignment.caseId, assignment.id)}>
              <span className="group__main">
                <span className="group__title">
                  {assignment.trade}
                  {assignment.crewName && `・${assignment.crewName}`}
                </span>
                <span className="muted">
                  {assignment.caseName}
                  {assignment.confirmedAt && '・師傅已確認'}
                </span>
                {doneOnDay(assignment, today) && <span className="badge badge--confirmed crew-row__done">已完工</span>}
                {assignment.reschedule && <span className="text-danger">師傅要求改期，請到排程處理</span>}
              </span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
            <span className="crew-row__actions">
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
            {assignment.agreedPay === null && !assignment.dayRate && (
              <CrewPayQuickEdit crew={assignment} who={assignment.crewName || `${assignment.trade}師傅`} onSaved={paySaved} />
            )}
          </li>
        ))}
      </ul>
      {offNotice}
      {calendarLink}
    </section>
  )
}

export default UpcomingCrews
