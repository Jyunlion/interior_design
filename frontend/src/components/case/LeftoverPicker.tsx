import { useState } from 'react'
import type { LeftoverVisit } from '../../api/types.ts'
import { keptRecordsText, toldText, visitName } from '../../lib/leftoverVisits.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import '../../styles/leftover-visits.css'
import { errorMessage } from '../../api/request.ts'
import { formatDayRange } from '../../lib/dateText.ts'

type Props = { visits: LeftoverVisit[]; onCallOff: (visitIds: number[]) => Promise<void> }

function LeftoverPicker({ visits, onCallOff }: Props) {
  const [kept, setKept] = useState<number[]>([])
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const picked = visits.filter(({ id }) => !kept.includes(id))

  const callOff = () =>
    void run(async () => {
      try {
        await onCallOff(picked.map(({ id }) => id))
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  return (
    <fieldset className="leftover-picker">
      <legend>哪些不用再進場？</legend>
      <ul className="group">
        {visits.map((visit) => (
          <li key={visit.id}>
            <label className="checkbox leftover-picker__visit">
              <input
                type="checkbox"
                checked={!kept.includes(visit.id)}
                onChange={(event) => setKept((current) => (event.target.checked ? current.filter((id) => id !== visit.id) : [...current, visit.id]))}
              />
              <span className="group__main">
                <span className="group__title">{visitName(visit)}</span>
                <span className="muted">
                  {formatDayRange(visit.startsOn, visit.endsOn)}，{toldText(visit)}
                </span>
                {keptRecordsText(visit) && <span className="muted">{keptRecordsText(visit)}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <ErrorText message={error} />
      <button type="button" className="button button--primary button--block" disabled={busy || picked.length === 0} onClick={callOff}>
        {picked.length === 0 ? '先選不用再進場的' : `這 ${picked.length} 次不用再進場`}
      </button>
    </fieldset>
  )
}

export default LeftoverPicker
