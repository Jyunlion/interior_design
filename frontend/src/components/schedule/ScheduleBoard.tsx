import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import type { Appointment, OpenMaterialOrder, ScheduledCrew } from '../../api/types.ts'
import { appointmentWhen } from '../../lib/appointments.ts'
import { type BoardDelivery, type BoardMeeting, type BoardRow, type BoardVisit, bookCrewPath, type Clash, clashesOf, clashSites } from '../../lib/scheduleBoard.ts'
import { formatDay, formatDayRange } from '../../lib/schedule.ts'
import { monthDay } from '../../lib/moneyLineState.ts'
import { weekdayLabels } from '../../lib/workCalendar.ts'
import '../../styles/schedule-board.css'

export type BoardChoice = { crew: ScheduledCrew } | { appointment: Appointment } | { orders: OpenMaterialOrder[] }

type Props = {
  rows: BoardRow[]
  dates: string[]
  today: string
  clashes: Clash[]
  shownDay: { day: string } | null
  onOpen: (choice: BoardChoice, opener: HTMLElement) => void
}

const dayClass = { work: '', off: ' board__part--off', clash: ' board__part--clash' }

function ScheduleBoard({ rows, dates, today, clashes, shownDay, onOpen }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const from = dates[0]
  const resting = (day: string) => rows.some(({ caseId }) => caseId > 0) && rows.every((row) => row.caseId === 0 || row.days.some(({ date, off }) => date === day && off !== ''))

  useEffect(() => {
    scroller.current?.scrollTo?.(0, 0)
  }, [from])

  useEffect(() => {
    const header = shownDay && scroller.current?.querySelector<HTMLElement>(`[data-day="${shownDay.day}"]`)
    if (header) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const name = scroller.current?.querySelector<HTMLElement>('.board__corner')
      scroller.current?.scrollTo?.({ left: header.offsetLeft - (name?.offsetWidth ?? 0), behavior: reduced ? 'auto' : 'smooth' })
    }
  }, [shownDay])

  return (
    <div className="board">
      <div ref={scroller} className="board__scroll">
        <div className="board__row board__head" aria-hidden="true">
          <span className="board__corner">工地</span>
          {dates.map((day) => (
            <span key={day} data-day={day} className={`board__day${day === today ? ' board__day--today' : ''}${resting(day) ? ' board__day--off' : ''}`}>
              <span>{day === today ? '今天' : `${weekdayOf(day)}${resting(day) ? ' 休' : ''}`}</span>
              <strong>{monthDay(day)}</strong>
            </span>
          ))}
        </div>
        <ul className="board__sites" aria-label="各工地這兩週的行程">
          {rows.map((row) => (
            <li key={row.caseId} className="board__row" style={{ gridTemplateRows: `repeat(${row.lanes}, var(--board-lane))` }}>
              <Link className="board__site" to={row.caseId === 0 ? '/intakes' : `/cases/${row.caseId}?tab=schedule`}>
                <span className="board__name">{row.name}</span>
              </Link>
              {row.days.map((day, index) => {
                const place = { gridColumn: index + 2 }
                const className = `board__cell${day.date === today ? ' board__cell--today' : ''}${day.off ? ' board__cell--off' : ''}`
                return day.free ? (
                  <Link key={day.date} className={className} style={place} to={bookCrewPath(row.caseId, day.date)} aria-label={`${row.name} ${formatDay(day.date)}排工班`} tabIndex={-1} />
                ) : (
                  <span key={day.date} className={className} style={place} />
                )
              })}
              {row.visits.map((visit) => (
                <VisitBar key={visit.crew.id} visit={visit} clashes={clashesOf(clashes, visit.crew.id)} onOpen={(opener) => onOpen({ crew: visit.crew }, opener)} />
              ))}
              {row.meetings.map((meeting) => (
                <MeetingBar key={`${meeting.appointment.intakeId ?? 0}-${meeting.appointment.id}`} meeting={meeting} onOpen={(opener) => onOpen({ appointment: meeting.appointment }, opener)} />
              ))}
              {row.deliveries.map((delivery) => (
                <DeliveryBar key={`delivery-${delivery.start}`} delivery={delivery} onOpen={(opener) => onOpen({ orders: delivery.orders }, opener)} />
              ))}
            </li>
          ))}
        </ul>
      </div>
      <ul className="board__legend" aria-label="圖例">
        <li>
          <span className="board__key board__key--confirmed" /> 師傅已確認
        </li>
        <li>
          <span className="board__key" /> 還沒確認
        </li>
        <li>
          <span className="board__key board__key--off" /> 不能施工
        </li>
        {clashes.length > 0 && (
          <li>
            <span className="board__key board__key--clash" /> 撞期
          </li>
        )}
        <li>點空白的日子排工班</li>
      </ul>
    </div>
  )
}

function weekdayOf(day: string): string {
  return weekdayLabels[new Date(`${day}T00:00:00Z`).getUTCDay()]
}

function visitStatus(crew: ScheduledCrew): string {
  return crew.doneAt ? '已完工' : crew.reschedule ? '師傅要求改期' : crew.confirmedAt ? '師傅已確認' : '還沒確認進場'
}

function VisitBar({ visit, clashes, onOpen }: { visit: BoardVisit; clashes: Clash[]; onOpen: (opener: HTMLElement) => void }) {
  const { crew } = visit
  const tone = crew.doneAt ? 'done' : crew.confirmedAt ? 'confirmed' : 'open'
  const second = crew.doneAt ? '✓ 完工' : crew.reschedule ? '要改期' : crew.crewName
  const label = [
    crew.trade,
    ...(second === crew.crewName ? [] : [second]),
    crew.crewName,
    crew.caseName,
    formatDayRange(crew.startsOn, crew.endsOn),
    visitStatus(crew),
    ...clashes.map((clash) => `撞期，也排在${clashSites(clash, crew.caseId)}`),
  ]
  return (
    <button
      type="button"
      className={`board__bar board__bar--${tone}${visit.startsEarlier ? ' board__bar--from-before' : ''}${visit.endsLater ? ' board__bar--goes-on' : ''}${clashes.length > 0 ? ' board__bar--clash' : ''}`}
      style={{ gridColumn: `${visit.start + 2} / span ${visit.span}`, gridRow: visit.lane + 1 }}
      aria-label={label.filter(Boolean).join('，')}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className="board__parts" aria-hidden="true">
        {visit.days.map((day, index) => (
          <span key={index} className={`board__part${dayClass[day]}`} />
        ))}
      </span>
      <span className="board__label">
        <span className="board__trade">{crew.trade}</span>
        {second && <span className={crew.reschedule && !crew.doneAt ? 'board__who text-danger' : 'board__who'}>{second}</span>}
      </span>
    </button>
  )
}

function MeetingBar({ meeting, onOpen }: { meeting: BoardMeeting; onOpen: (opener: HTMLElement) => void }) {
  const { appointment } = meeting
  const who = appointment.intakeId ? '新客' : '業主'
  return (
    <button
      type="button"
      className="board__bar board__bar--meeting"
      style={{ gridColumn: meeting.start + 2, gridRow: meeting.lane + 1 }}
      aria-label={[`${who} ${appointment.startsAt || '到場'}`, appointment.title, appointment.caseName, appointmentWhen(appointment)].filter(Boolean).join('，')}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className="board__label">
        <span className="board__trade">{who}</span>
        <span className="board__who">{appointment.startsAt || '到場'}</span>
      </span>
    </button>
  )
}

function DeliveryBar({ delivery: { orders, start, lane }, onOpen }: { delivery: BoardDelivery; onOpen: (opener: HTMLElement) => void }) {
  const late = orders.some((order) => order.warnings.length > 0)
  return (
    <button
      type="button"
      className={`board__bar board__bar--delivery${late ? ' board__bar--late' : ''}`}
      style={{ gridColumn: start + 2, gridRow: lane + 1 }}
      aria-label={['到貨', orders.map(({ item }) => item).join('、'), orders[0].caseName, formatDay(orders[0].expectedOn)].join('，')}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className="board__label">
        <span className="board__trade">到貨</span>
        <span className="board__who">{orders.length > 1 ? `${orders.length} 項` : orders[0].item}</span>
      </span>
    </button>
  )
}

export default ScheduleBoard
