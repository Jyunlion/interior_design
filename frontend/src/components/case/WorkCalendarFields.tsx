import { useState } from 'react'
import type { CaseInput } from '../../api/types.ts'
import { useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import { weekdayLabels } from '../../lib/workCalendar.ts'
import UndoNotice from '../UndoNotice.tsx'
import { formatDay } from '../../lib/dateText.ts'
import SeenBy from '../SeenBy.tsx'

type CalendarFields = Pick<CaseInput, 'offWeekdays' | 'workOnHolidays' | 'extraOffDates' | 'workHours'>

type Props = {
  value: CalendarFields
  startOn?: string
  finishOn?: string
  holidayThroughYear?: number
  onChange: (patch: Partial<CalendarFields>) => void
}

function WorkCalendarFields({ value, startOn = '', finishOn = '', holidayThroughYear = 0, onChange }: Props) {
  const beyondHolidayData = holidayThroughYear > 0 && !value.workOnHolidays && [startOn, finishOn].some((day) => day !== '' && Number(day.slice(0, 4)) > holidayThroughYear)
  const [extraDate, setExtraDate] = useState('')

  const removal = useUndoableRemoval(value.extraOffDates, (dates) => onChange({ extraOffDates: dates.toSorted() }))

  function toggleWeekday(day: number) {
    const next = value.offWeekdays.includes(day) ? value.offWeekdays.filter((d) => d !== day) : [...value.offWeekdays, day].sort((a, b) => a - b)
    onChange({ offWeekdays: next })
  }

  function addExtraDate() {
    if (!extraDate || value.extraOffDates.includes(extraDate)) {
      setExtraDate('')
      return
    }
    onChange({ extraOffDates: [...value.extraOffDates, extraDate].sort() })
    setExtraDate('')
  }

  return (
    <fieldset className="stack fieldset">
      <legend>可施工日</legend>
      <div className="field">
        <span id="off-weekdays-label">哪幾天不能施工</span>
        <div className="chip-row weekday-chips" role="group" aria-labelledby="off-weekdays-label">
          {weekdayLabels.map((label, day) => {
            const off = value.offWeekdays.includes(day)
            return (
              <button
                key={label}
                type="button"
                className={`chip-link${off ? ' chip-link--active' : ''}`}
                aria-pressed={off}
                aria-label={`週${label}不施工`}
                onClick={() => toggleWeekday(day)}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={!value.workOnHolidays} onChange={(e) => onChange({ workOnHolidays: !e.target.checked })} />
        國定假日不施工（含補假，依人事行政總處行事曆）
      </label>
      {beyondHolidayData && <p className="hint">國定假日資料只到 {holidayThroughYear} 年，之後的假日不會自動排除，請用下方「其他不施工日」補上。</p>}
      <div className="field">
        <label htmlFor="extra-off-date">其他不施工日（選填，例：社區大掃除）</label>
        <div className="row">
          <input id="extra-off-date" className="input" type="date" value={extraDate} onChange={(e) => setExtraDate(e.target.value)} onBlur={addExtraDate} />
          <button type="button" className="button button--secondary button--small work-calendar__add" disabled={!extraDate} onClick={addExtraDate}>
            加入
          </button>
        </div>
        {value.extraOffDates.length > 0 && (
          <div className="chip-row" role="group" aria-label="已加入的不施工日">
            {value.extraOffDates.map((date) => (
              <button
                key={date}
                type="button"
                className="chip-link"
                aria-label={`移除 ${formatDay(date)}`}
                onClick={() => removal.remove(date, formatDay(date))}
              >
                {formatDay(date)} ✕
              </button>
            ))}
          </div>
        )}
        <UndoNotice removal={removal} />
      </div>
      <label className="field">
        <span>
          可施工時間（選填）
          <SeenBy who="crew" />
        </span>
        <input
          className="input"
          maxLength={100}
          value={value.workHours}
          placeholder="例：08:30–17:30，12:00–13:30 禁止敲打"
          onChange={(e) => onChange({ workHours: e.target.value })}
        />
        <span className="hint">只寫幾點到幾點。</span>
      </label>
    </fieldset>
  )
}

export default WorkCalendarFields
