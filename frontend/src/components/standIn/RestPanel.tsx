import type { StandIn } from '../../api/types.ts'
import { formatDay } from '../../lib/schedule.ts'
import { reportedText } from '../../lib/standIn.ts'

type Props = { standIn: StandIn; days: string[]; busy: boolean; onFrom: (day: string) => void }

function RestPanel({ standIn: { visit, reported, rest }, days, busy, onFrom }: Props) {
  if (!rest) {
    return null
  }
  return (
    <section className="card stand-in-rest" aria-label="交給別人的日子">
      <p>
        {visit.crewName}已經回報過{reportedText(reported)}，都留在他那筆。
        {rest.keeps ? `他做到 ${formatDay(rest.keeps.endsOn)}，後面交給別人。` : '他這次改成不用再進場，整段交給別人。'}
      </p>
      {days.length > 1 ? (
        <label className="stand-in-rest__from">
          從
          <select className="input" aria-label="從哪一天開始換人" value={rest.startsOn} disabled={busy} onChange={(event) => onFrom(event.target.value)}>
            {days.map((day) => (
              <option key={day} value={day}>
                {formatDay(day)}
              </option>
            ))}
          </select>
          到 {formatDay(rest.endsOn)}換人做
        </label>
      ) : (
        <p>
          <strong>{formatDay(rest.startsOn)}換人做</strong>
        </p>
      )}
    </section>
  )
}

export default RestPanel
