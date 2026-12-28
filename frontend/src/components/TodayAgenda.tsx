import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { Appointment, Case } from '../api/types.ts'
import { foldRows } from '../lib/foldRows.ts'
import { todayInTaipei } from '../lib/format.ts'
import { agendaRows, nextVisit, nextVisitText, newTimeText, siteListPath, visitPath, type AgendaRow } from '../lib/todayAgenda.ts'
import { useLoaded, type Loaded } from '../lib/useLoaded.ts'
import { awayToday, daysAwayPath } from '../lib/awayDays.ts'
import AgendaLink from './AgendaLink.tsx'
import MoreRows from './MoreRows.tsx'
import '../styles/today-agenda.css'
import { formatDay } from '../lib/dateText.ts'
import { offCasesOnDay } from '../lib/crewsOnDay.ts'
import { wrapUpPath, wrapUpTime } from '../lib/wrapUpPath.ts'

const rowsShown = 4

function Row({ row: { when, title, detail, to, done, warning, phone, prepare } }: { row: AgendaRow }) {
  return (
    <li className="crew-row">
      <Link className="group__link today-agenda__link" to={to}>
        <span className="today-agenda__when">{when}</span>
        <span className="group__main today-agenda__main">
          <span className="group__title">{title}</span>
          <span className="muted">{detail}</span>
          {done && <span className="badge badge--confirmed crew-row__done">已完工</span>}
          {warning && <span className="text-danger">{warning}</span>}
        </span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      {phone && (
        <span className="crew-row__actions">
          <a className="button button--secondary button--small" href={`tel:${phone.number}`} data-call={`visit:${phone.visitId}`} aria-label={`撥打給${phone.who}`}>
            撥打
          </a>
        </span>
      )}
      {prepare && <AgendaLink caseId={prepare.caseId} name={prepare.name} />}
    </li>
  )
}

function TodayAgenda({ cases, visits }: { cases: Case[]; visits: Loaded<Appointment[]> }) {
  const today = todayInTaipei()
  const crews = useLoaded(today, () => api.listSchedule(today, today))
  const away = awayToday(useLoaded('away', api.listAwayPeriods).value, today)
  const [all, setAll] = useState(false)
  const failed = [visits, crews].filter(({ phase }) => phase === 'failed')
  const loading = visits.phase === 'loading' || crews.phase === 'loading'
  const rows = agendaRows(visits.value ?? [], crews.value ?? [], cases, today)
  const offCases = offCasesOnDay(crews.value ?? [], today)
  const { first, hidden } = foldRows(rows, Math.max(rowsShown, rows.filter(({ visit }) => visit).length))
  const siteList = siteListPath(visits.value ?? [], crews.value ?? [], today)
  const next = nextVisit(visits.value ?? [], today)
  const free = rows.length === 0 && !offCases

  if (cases.length === 0 && rows.length === 0 && failed.length === 0 && !visits.value?.length && !away) {
    return null
  }
  return (
    <section className="stack" aria-label="今天的行程">
      <div className="today-agenda__head">
        <h2 className="section-title">今天 {formatDay(today)}</h2>
        {siteList && (
          <Link className="today-agenda__more" to={siteList}>
            到場清單 ›
          </Link>
        )}
        <Link className="today-agenda__more" to="/schedule">
          看兩週行程 ›
        </Link>
      </div>
      {away && (
        <Link className="today-agenda__more today-agenda__away" to={daysAwayPath}>
          {away} ›
        </Link>
      )}
      {rows.length > 0 && (
        <ul className="group">
          {(all ? rows : first).map((row) => (
            <Row key={row.key} row={row} />
          ))}
          <MoreRows hidden={hidden} open={all} onToggle={() => setAll(!all)} />
        </ul>
      )}
      {failed.length > 0 && (
        <p className="notice notice--action" role="alert">
          <span>今天的行程沒有讀完整。</span>
          <button type="button" className="button button--secondary button--small" onClick={() => failed.forEach(({ reload }) => reload())}>
            再試一次
          </button>
        </p>
      )}
      {failed.length === 0 && loading && rows.length === 0 && <p className="muted">讀取今天的行程…</p>}
      {offCases && <p className="muted">今天不能施工：{offCases}</p>}
      {failed.length === 0 && !loading && (free || next) && (
        <p className="today-agenda__next">
          <span className="muted">{free ? '今天沒有排行程' : '今天沒有約人'}</span>
          {next && <Link to={visitPath(next)}>下一個約 {nextVisitText(next, today)} ›</Link>}
        </p>
      )}
      {(visits.value ?? []).filter(({ moving }) => moving).map((visit) => (
        <Link key={`${visit.intakeId}-${visit.id}`} className="today-agenda__more today-agenda__away" to={visitPath(visit)}>
          {newTimeText(visit)} ›
        </Link>
      ))}
      {wrapUpTime() && (
        <Link className="today-agenda__wrap-up" to={wrapUpPath}>
          <span>
            <strong>今天收尾</strong> 沒寫的、明天沒確認的
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      )}
    </section>
  )
}

export default TodayAgenda
