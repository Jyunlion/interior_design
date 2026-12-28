import { formatDay } from '../../lib/dateText.ts'
import type { QuickDay } from '../../lib/quickDays.ts'
import '../../styles/quick-days.css'

type Props = { days: QuickDay[]; plannedOn: string; today: string; picked: string; onPick: (day: string) => void }

function QuickDays({ days, plannedOn, today, picked, onPick }: Props) {
  if (days.length === 0) {
    return null
  }
  return (
    <div className="quick-days" role="group" aria-label="快速選日期">
      <p>{plannedOn < today ? `從今天 ${formatDay(today)}算起` : `原訂 ${formatDay(plannedOn)}，改到`}</p>
      {days.map(({ label, day }) => (
        <button key={day} type="button" className="quick-days__day" aria-pressed={picked === day} onClick={() => onPick(day)}>
          <span>{label}</span> <strong>{formatDay(day)}</strong>
        </button>
      ))}
    </div>
  )
}

export default QuickDays
