import type { StandIn, CrewDates } from '../../api/types.ts'
import { reportedText, daysToGive, pickedDates, whoWorksText } from '../../lib/standIn.ts'
import { formatDay } from '../../lib/dateText.ts'

type Props = { standIn: StandIn; busy: boolean; onPick: (dates: CrewDates) => void }

function RestPanel({ standIn, busy, onPick }: Props) {
  const { visit, reported = [], rest } = standIn
  const days = daysToGive(standIn)
  if (!rest && days.length < 2) {
    return null
  }
  const picked = pickedDates(standIn)
  const last = days.findLast((day) => day <= picked.endsOn) ?? picked.endsOn
  const pick = (startsOn: string, endsOn: string) => onPick({ startsOn, endsOn: endsOn === days.at(-1) ? visit.endsOn : endsOn })
  const options = (listed: string[]) =>
    listed.map((day) => (
      <option key={day} value={day}>
        {formatDay(day)}
      </option>
    ))
  return (
    <section className="card stand-in-rest" aria-label="交給別人的日子">
      {days.length > 1 ? (
        <div className="stand-in-rest__days">
          <label className="field">
            <span>從哪天換人</span>
            <select className="input" value={picked.startsOn} disabled={busy} onChange={({ target }) => pick(target.value, target.value > last ? target.value : last)}>
              {options(days)}
            </select>
          </label>
          <label className="field">
            <span>到哪天</span>
            <select className="input" value={last} disabled={busy} onChange={({ target }) => pick(picked.startsOn < (standIn.days?.[0] ?? '') && target.value !== days.at(-1) ? (standIn.days?.[0] ?? picked.startsOn) : picked.startsOn, target.value)}>
              {options(days.filter((day) => day >= picked.startsOn))}
            </select>
          </label>
        </div>
      ) : (
        <p>
          <strong>{formatDay(picked.startsOn)}換人做</strong>
        </p>
      )}
      <p role="status">{whoWorksText(standIn)}</p>
      {reported.length > 0 && (
        <p className="muted">
          {visit.crewName}回報過的{reportedText(reported)}都留在他那筆。
        </p>
      )}
    </section>
  )
}

export default RestPanel
