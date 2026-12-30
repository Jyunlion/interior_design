import { tapeDayCount, tapeDays, type TapeLane } from '../../lib/visitTape.ts'
import '../../styles/visit-tape.css'

type Props = { label: string; from: string; today: string; lanes: TapeLane[] }

const place = (days: number) => `${(days / tapeDayCount) * 100}%`

function LaneName({ lane }: { lane: TapeLane }) {
  const first = lane.marks.findIndex(Boolean)
  const late = first > tapeDayCount / 2
  const name = (
    <span className="visit-tape__name">
      {lane.name}
      {lane.note && <span className="visit-tape__note" aria-hidden="true">・{lane.note}</span>}
    </span>
  )
  const spoken = <span className="visually-hidden">：{lane.spoken}</span>
  const style = late ? { justifyContent: 'flex-end' } : { paddingInlineStart: place(Math.max(0, first)) }
  return lane.href ? (
    <a className="visit-tape__label visit-tape__label--link" style={style} href={lane.href}>
      {name}
      {spoken}
    </a>
  ) : (
    <span className="visit-tape__label" style={style}>
      {name}
      {spoken}
    </span>
  )
}

function VisitTape({ label, from, today, lanes }: Props) {
  const days = tapeDays(from)
  return (
    <section className="card visit-tape" aria-label={label}>
      <div className="visit-tape__scale" aria-hidden="true">
        {days.map(({ day, weekday, date, startsWeek }) => (
          <span key={day} className={`visit-tape__day${day === today ? ' visit-tape__day--today' : ''}${startsWeek ? ' visit-tape__day--week' : ''}`}>
            <span>{day === today ? '今' : weekday}</span>
            <strong>{date}</strong>
          </span>
        ))}
      </div>
      {lanes.length === 0 ? (
        <p className="visit-tape__empty">這兩週沒有排</p>
      ) : (
        <ul className="visit-tape__lanes">
          {lanes.map((lane) => (
            <li key={lane.key}>
              <LaneName lane={lane} />
              <span className="visit-tape__track" aria-hidden="true">
                {lane.marks.map((mark, index) => (
                  <span key={days[index].day} className={`visit-tape__cell${mark ? ` visit-tape__cell--${mark}` : ''}${days[index].startsWeek ? ' visit-tape__cell--week' : ''}`} />
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default VisitTape
