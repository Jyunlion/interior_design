import { api } from '../../api/client.ts'
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react'
import type { CaseCrewAssignment, CrewAssignment, CrewBookVisit, WorkCalendar } from '../../api/types.ts'
import { dayAfterKey, monthsTitle, turnWeeks, weeksFrom, weeksShowing, weekStart } from '../../lib/calendarWeeks.ts'
import { addDays, formatDay, monthDay } from '../../lib/dateText.ts'
import { scheduledCrewsOnDay } from '../../lib/crewsOnDay.ts'
import { offReason, weekdayLabels } from '../../lib/workCalendar.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import LookupNote from '../LookupNote.tsx'
import TradeIcon from '../TradeIcon.tsx'

export type DayAsked = 'start' | 'end'

type Props = {
  startsOn: string
  endsOn: string
  asked: DayAsked
  today: string
  calendar?: WorkCalendar
  siteVisits: (CrewAssignment | CaseCrewAssignment)[]
  crewName: string
  caseId: number
  elsewhere: CrewBookVisit[]
  unlisted: boolean
  onPick: (day: string) => void
}

const iconsPerDay = 2
const daysShown = 28

type DayNotes = { trades: string[]; elsewhere: string; off: string }

function VisitCalendar({ startsOn, endsOn, asked, today, calendar, siteVisits, crewName, caseId, elsewhere, unlisted, onPick }: Props) {
  const lastDay = endsOn >= startsOn ? endsOn : startsOn
  const [first, setFirst] = useState(weekStart(startsOn || today))
  const [shownStart, setShownStart] = useState(startsOn)
  const [cursor, setCursor] = useState(startsOn || today)
  const [focusDay, setFocusDay] = useState('')
  const grid = useRef<HTMLTableElement>(null)
  if (startsOn !== shownStart) {
    setShownStart(startsOn)
    if (startsOn) {
      setFirst(weeksShowing(first, startsOn))
      setCursor(startsOn)
    }
  }

  useLayoutEffect(() => {
    if (focusDay) {
      grid.current?.querySelector<HTMLElement>(`[data-day="${focusDay}"]`)?.focus()
    }
  }, [focusDay])

  const bookings = useLoaded(unlisted ? `crew-days:${first}` : null, () => api.listSchedule(first, addDays(first, daysShown - 1)))
  const booked = (bookings.value ?? []).filter((visit) => visit.caseId !== caseId && !visit.doneAt && visit.crewName.trim() === crewName.trim())

  const notesOf = (day: string): DayNotes => ({
    trades: [...new Set(scheduledCrewsOnDay<CrewAssignment>(siteVisits, day).map(({ trade }) => trade))],
    elsewhere: elsewhere.find((visit) => visit.startsOn <= day && day <= visit.endsOn)?.caseName ?? scheduledCrewsOnDay(booked, day)[0]?.caseName ?? '',
    off: offReason(calendar, day),
  })

  const weeks = weeksFrom(first).map((week) => week.map((day) => ({ day, notes: notesOf(day) })))
  const shown = weeks.flat()
  const trades = [...new Set(shown.flatMap(({ notes }) => notes.trades))]
  const tabStop = weeksShowing(first, cursor) === first ? cursor : first

  function turn(direction: 1 | -1) {
    setFirst(turnWeeks(first, direction))
    setFocusDay('')
  }

  function moveBy(event: KeyboardEvent, day: string) {
    const next = event.altKey || event.ctrlKey || event.metaKey ? null : dayAfterKey(event.key, day)
    if (next) {
      event.preventDefault()
      setFirst(weeksShowing(first, next))
      setCursor(next)
      setFocusDay(next)
    }
  }

  return (
    <div className="visit-calendar" role="group" aria-label="在日曆上點日期">
      <div className="visit-calendar__head">
        <button type="button" className="button button--quiet" aria-label="往前四週" onClick={() => turn(-1)}>
          ‹
        </button>
        <strong aria-live="polite">{monthsTitle(first)}</strong>
        <button type="button" className="button button--quiet" aria-label="往後四週" onClick={() => turn(1)}>
          ›
        </button>
      </div>
      <table ref={grid} role="grid" aria-label={`${monthsTitle(first)}，點${asked === 'start' ? '第一天' : '最後一天'}`} aria-multiselectable="true">
        <thead>
          <tr>
            {weekdayLabels.map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].day}>
              {week.map(({ day, notes }) => {
                const inRange = startsOn !== '' && day >= startsOn && day <= lastDay
                const edge = inRange && (day === startsOn || day === lastDay)
                return (
                  <td key={day} aria-selected={inRange} className={inRange ? `visit-day--in${day === startsOn ? ' visit-day--first' : ''}${day === lastDay ? ' visit-day--last' : ''}` : undefined}>
                    <button
                      type="button"
                      data-day={day}
                      tabIndex={day === tabStop ? 0 : -1}
                      className={`visit-day${notes.off ? ' visit-day--off' : ''}${edge ? ' visit-day--edge' : ''}${day < today ? ' visit-day--gone' : ''}`}
                      aria-current={day === today ? 'date' : undefined}
                      aria-label={dayLabel(day, notes, { startsOn, endsOn, crewName })}
                      onClick={() => {
                        setCursor(day)
                        onPick(day)
                      }}
                      onKeyDown={(event) => moveBy(event, day)}
                    >
                      <span className="visit-day__number">{day.endsWith('-01') ? monthDay(day) : Number(day.slice(8))}</span>
                      <span className="visit-day__trades">
                        {notes.trades.slice(0, iconsPerDay).map((trade) => (
                          <TradeIcon key={trade} trade={trade} size="small" />
                        ))}
                        {notes.trades.length > iconsPerDay && <span>+{notes.trades.length - iconsPerDay}</span>}
                      </span>
                      {notes.elsewhere && <span className="visit-day__elsewhere" />}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="visit-calendar__legend" aria-label="日曆上的標記">
        {trades.map((trade) => (
          <li key={trade} className="trade-name">
            <TradeIcon trade={trade} size="small" />
            {trade}
          </li>
        ))}
        {shown.some(({ notes }) => notes.elsewhere) && (
          <li className="trade-name">
            <span className="visit-calendar__tape" aria-hidden="true" />
            {crewName}在別案
          </li>
        )}
        {shown.some(({ notes }) => notes.off) && (
          <li className="trade-name">
            <span className="visit-calendar__off" aria-hidden="true" />
            不能施工
          </li>
        )}
      </ul>
      {unlisted && <LookupNote need={bookings} failed={`沒查到${crewName}在別案的日子`} />}
    </div>
  )
}

function dayLabel(day: string, { trades, elsewhere, off }: DayNotes, { startsOn, endsOn, crewName }: Pick<Props, 'startsOn' | 'endsOn' | 'crewName'>): string {
  return [
    formatDay(day),
    day === startsOn && '第一天',
    day === endsOn && '最後一天',
    trades.length > 0 && `${trades.join('、')}在場`,
    elsewhere && `${crewName}在${elsewhere}`,
    off && `不能施工（${off}）`,
  ]
    .filter(Boolean)
    .join('，')
}

export default VisitCalendar
