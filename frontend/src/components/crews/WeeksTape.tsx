import type { CrewBookVisit } from '../../api/types.ts'
import { bookDays, stripMondays, stripSpans } from '../../lib/crewBook.ts'
import { monthDay } from '../../lib/dateText.ts'

const at = (days: number) => `${(days / bookDays) * 100}%`

export function WeeksScale({ today }: { today: string }) {
  return (
    <p className="weeks-scale" aria-hidden="true">
      <span>今天</span>
      {stripMondays(today)
        .filter(({ at: day }) => day > 1)
        .map(({ at: day, day: date }) => (
          <span key={date} style={{ left: at(day) }}>
            {monthDay(date)}
          </span>
        ))}
    </p>
  )
}

type Props = { visits: Pick<CrewBookVisit, 'id' | 'startsOn' | 'endsOn' | 'confirmed'>[]; today: string }

export function WeeksTape({ visits, today }: Props) {
  return (
    <span className="weeks-tape" aria-hidden="true">
      {stripSpans(visits, today).map(({ from, days, confirmed }) => (
        <span key={`${from}-${days}`} className={confirmed ? 'weeks-tape__work' : 'weeks-tape__work weeks-tape__work--asked'} style={{ left: at(from), width: at(days) }} />
      ))}
      <span className="weeks-tape__days" />
      {stripMondays(today).map(({ at: day, day: date }) => (
        <span key={date} className="weeks-tape__week" style={{ left: at(day) }} />
      ))}
    </span>
  )
}
