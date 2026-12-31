import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import type { Appointment, DayRange, OpenMaterialOrder, ScheduledCrew } from '../../api/types.ts'
import { confirmedText } from '../../lib/phoneConfirm.ts'
import { appointmentWhen, movingText } from '../../lib/appointments.ts'
import { awayOn } from '../../lib/awayDays.ts'
import { monthDay, formatDay, formatDayRange } from '../../lib/dateText.ts'
import { type BoardDelivery, type BoardMeeting, type BoardRow, type BoardVisit, bookCrewPath, type Clash, clashesOf, clashSites } from '../../lib/scheduleBoard.ts'
import { canChange, dayEdge, monthSpans, type PickedDays, type ProposedSpan, type VisitChange } from '../../lib/scheduleDrag.ts'
import { weekdayLabels } from '../../lib/workCalendar.ts'
import '../../styles/schedule-board.css'
import TradeIcon from '../TradeIcon.tsx'

export type BoardChoice = { crew: ScheduledCrew; change?: VisitChange } | { appointment: Appointment } | { orders: OpenMaterialOrder[] }

export type Desk = {
  proposed: { crew: ScheduledCrew; shape: ProposedSpan | null } | null
  picked: { caseId: number; days: PickedDays } | null
  openCrewId?: number
}

const boardKeysHint = { moved: 'board-keys-move', extended: 'board-keys-last-day' }

type Props = {
  rows: BoardRow[]
  dates: string[]
  today: string
  clashes: Clash[]
  away: DayRange[]
  shownDay: { day: string } | null
  onOpen: (choice: BoardChoice, opener: HTMLElement) => void
  desk?: Desk
}

const dayClass = { work: '', off: ' board__part--off', clash: ' board__part--clash' }

function ScheduleBoard({ rows, dates, today, clashes, away, shownDay, onOpen, desk }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const from = dates[0]
  const edgeClass = (day: string, name: string) => (desk && dayEdge(day) ? ` ${name}--${dayEdge(day)}` : '')
  const isAway = (day: string) => awayOn(away, day) !== undefined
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
    <div className={`board${desk ? ' board--desk reveal-row' : ''}`}>
      <div ref={scroller} className="board__scroll">
        <div className="board__row board__head" aria-hidden="true">
          <span className="board__corner">工地</span>
          {desk &&
            monthSpans(dates).map(({ label, start, span }) => (
              <span key={start} className={`board__month${start > 0 ? ' board__month--next' : ''}`} style={{ gridColumn: `${start + 2} / span ${span}` }}>
                {span > 1 && <span>{label}</span>}
              </span>
            ))}
          {dates.map((day) => (
            <span key={day} data-day={day} className={`board__day${day === today ? ' board__day--today' : ''}${resting(day) ? ' board__day--off' : ''}${edgeClass(day, 'board__day')}`}>
              <span>
                {day === today ? '今天' : weekdayOf(day)}
                {day !== today && resting(day) && <span className="board__rest"> 休</span>}
              </span>
              <strong>{desk ? Number(day.slice(8)) : monthDay(day)}</strong>
              {isAway(day) && <span className="board__away">不在</span>}
            </span>
          ))}
        </div>
        <ul className="board__sites" aria-label={`各工地這${desk ? '四' : '兩'}週的行程`}>
          {rows.map((row) => (
            <li key={row.caseId} data-case={row.caseId} className="board__row" style={{ gridTemplateRows: `repeat(${row.lanes}, minmax(var(--board-lane), auto))` }}>
              <Link className="board__site" to={row.caseId === 0 ? '/intakes' : `/cases/${row.caseId}?tab=schedule`} title={desk && row.name}>
                <span className="board__name">{row.name}</span>
                {row.unbooked && <span className="board__unbooked">還沒排</span>}
              </Link>
              {row.days.map((day, index) => {
                const place = { gridColumn: index + 2 }
                const className = `board__cell${day.date === today ? ' board__cell--today' : ''}${day.off ? ' board__cell--off' : ''}${isAway(day.date) ? ' board__cell--away' : ''}${edgeClass(day.date, 'board__cell')}`
                return day.free ? (
                  <Link key={day.date} className={className} style={place} to={bookCrewPath(row.caseId, day.date)} aria-label={`${row.name} ${formatDay(day.date)}排工班${isAway(day.date) ? '，你不在' : ''}`} tabIndex={desk && index === firstFree(row) ? 0 : -1} {...(desk && { 'data-free': index, draggable: false })} />
                ) : (
                  <span key={day.date} className={className} style={place} />
                )
              })}
              {row.visits.map((visit) => (
                <VisitBar key={visit.crew.id} visit={visit} clashes={clashesOf(clashes, visit.crew.id)} today={today} desk={desk} onOpen={(opener) => onOpen({ crew: visit.crew }, opener)} />
              ))}
              {desk?.proposed?.shape && desk.proposed.crew.caseId === row.caseId && <ProposedBar crew={desk.proposed.crew} shape={desk.proposed.shape} lane={row.visits.find(({ crew }) => crew.id === desk.proposed?.crew.id)?.lane ?? 0} />}
              {desk?.picked?.caseId === row.caseId && <span className="board__picked" data-shown-dates="" style={{ gridColumn: `${desk.picked.days.start + 2} / span ${desk.picked.days.span}` }} />}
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
        {dates.some(isAway) && (
          <li>
            <span className="board__key board__key--away" /> 你不在
          </li>
        )}
        {clashes.length > 0 && (
          <li>
            <span className="board__key board__key--clash" /> 撞期
          </li>
        )}
        <li className={desk && 'reveal'}>{desk ? '拖曳工班改日期，拖曳空白的日子排工班' : '點空白的日子排工班'}</li>
      </ul>
      {desk && (
        <p className="board__keys">
          <span id={boardKeysHint.moved}>←／→ 改日期，</span>
          <span id={boardKeysHint.extended}>Shift＋←／→ 改完成日，Enter 確認，Esc 取消</span>
        </p>
      )}
    </div>
  )
}

function firstFree(row: BoardRow): number {
  return row.days.findIndex(({ free }) => free)
}

function weekdayOf(day: string): string {
  return weekdayLabels[new Date(`${day}T00:00:00Z`).getUTCDay()]
}

function visitStatus(crew: ScheduledCrew): string {
  return crew.doneAt ? '已完工' : crew.reschedule ? '師傅要求改期' : confirmedText(crew) || '還沒確認進場'
}

function ProposedBar({ crew, shape, lane }: { crew: ScheduledCrew; shape: ProposedSpan; lane: number }) {
  return (
    <span
      className={`board__bar board__bar--proposed${shape.startsEarlier ? ' board__bar--from-before' : ''}${shape.endsLater ? ' board__bar--goes-on' : ''}${shape.days.includes('clash') ? ' board__bar--clash' : ''}`}
      data-shown-dates=""
      aria-hidden="true"
      style={{ gridColumn: `${shape.start + 2} / span ${shape.span}`, gridRow: lane + 1 }}
    >
      <BarParts days={shape.days} />
      <span className={shape.span > 1 ? 'board__label board__label--icon' : 'board__label'}>
        {shape.span > 1 && <TradeIcon trade={crew.trade} size="small" />}
        <span className="board__trade">{crew.trade}</span>
        {crew.crewName && <span className="board__who">{crew.crewName}</span>}
      </span>
    </span>
  )
}

function BarParts({ days }: Pick<BoardVisit, 'days'>) {
  return (
    <span className="board__parts" aria-hidden="true">
      {days.map((day, index) => (
        <span key={index} className={`board__part${dayClass[day]}`} />
      ))}
    </span>
  )
}

function VisitBar({ visit, clashes, today, desk, onOpen }: { visit: BoardVisit; clashes: Clash[]; today: string; desk?: Desk; onOpen: (opener: HTMLElement) => void }) {
  const { crew } = visit
  const can = desk ? canChange(crew, today) : null
  const keys = can && [can.moved && boardKeysHint.moved, can.extended && boardKeysHint.extended].filter(Boolean).join(' ')
  const tone = crew.doneAt ? 'done' : crew.confirmedAt ? 'confirmed' : 'open'
  const second = desk ? crew.crewName : crew.doneAt ? '✓ 完工' : crew.reschedule ? '要改期' : crew.crewName
  const label = [
    crew.trade,
    ...(second === crew.crewName ? [] : [second]),
    crew.crewName,
    ...(desk ? [visitStatus(crew)] : []),
    crew.caseName,
    formatDayRange(crew.startsOn, crew.endsOn),
    ...(desk ? [] : [visitStatus(crew)]),
    ...clashes.map((clash) => `撞期，也排在${clashSites(clash, crew.caseId)}`),
  ]
  return (
    <button
      type="button"
      className={`board__bar board__bar--${tone}${visit.startsEarlier ? ' board__bar--from-before' : ''}${visit.endsLater ? ' board__bar--goes-on' : ''}${clashes.length > 0 ? ' board__bar--clash' : ''}${can?.moved ? ' board__bar--movable' : ''}${desk?.proposed?.crew.id === crew.id ? ' board__bar--leaving' : ''}`}
      data-visit={crew.id}
      aria-describedby={keys || undefined}
      aria-current={desk?.openCrewId === crew.id || undefined}
      style={{ gridColumn: `${visit.start + 2} / span ${visit.span}`, gridRow: visit.lane + 1 }}
      aria-label={label.filter(Boolean).join('，')}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <BarParts days={visit.days} />
      <span className={visit.span > 1 ? 'board__label board__label--icon' : 'board__label'}>
        {visit.span > 1 && <TradeIcon trade={crew.trade} size="small" />}
        <span className="board__trade">{crew.trade}</span>
        {second && <span className={crew.reschedule && !crew.doneAt ? 'board__who text-danger' : 'board__who'}>{second}</span>}
        {desk && <span className={`board__state${crew.reschedule && !crew.doneAt ? ' text-danger' : ''}`}>{visitStatus(crew)}</span>}
      </span>
      {can?.extended && !visit.endsLater && <span className="board__grip" data-grip="" />}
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
      aria-label={[`${who} ${appointment.startsAt || '到場'}`, appointment.title, appointment.caseName, appointmentWhen(appointment), appointment.moving && movingText].filter(Boolean).join('，')}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className="board__label">
        <span className="board__trade">{who}</span>
        <span className="board__who">{appointment.moving ? '要改' : appointment.startsAt || '到場'}</span>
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
