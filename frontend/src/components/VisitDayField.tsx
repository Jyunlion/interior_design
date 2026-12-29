import { todayInTaipei } from '../lib/format.ts'
import { visitDayChoices, weekdayText } from '../lib/visitDays.ts'

type Props = { label: string; day: string; onPick: (day: string) => void }

export function VisitDayChips({ day, onPick }: Omit<Props, 'label'>) {
  return (
    <div className="todo-add__row" role="group" aria-label="常用日期">
      {visitDayChoices(todayInTaipei()).map(({ label, value }) => (
        <button key={label} type="button" className={`chip-link${day === value ? ' chip-link--active' : ''}`} aria-pressed={day === value} onClick={() => onPick(value)}>
          {label}
        </button>
      ))}
    </div>
  )
}

function VisitDayField({ label, day, onPick }: Props) {
  const weekday = weekdayText(day)
  return (
    <label className="field">
      <span>
        {label}
        {weekday && `（${weekday}）`}
      </span>
      <input className="input" type="date" required value={day} onChange={(event) => onPick(event.target.value)} />
    </label>
  )
}

export default VisitDayField
