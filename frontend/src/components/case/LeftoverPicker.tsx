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
  const [chosen, setChosen] = useState<number[]>([])
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const picked = visits.map(({ id }) => id).filter((id) => chosen.includes(id))

  const callOff = () =>
    void run(async () => {
      try {
        await onCallOff(picked)
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  return (
    <details className="leftover-fold">
      <summary>有人不用再進場？</summary>
      <fieldset className="leftover-picker">
        <legend className="visually-hidden">哪些不用再進場？</legend>
        <ul className="group">
          {visits.map((visit) => (
            <li key={visit.id}>
              <label className="checkbox leftover-picker__visit">
                <input
                  type="checkbox"
                  checked={picked.includes(visit.id)}
                  onChange={(event) => setChosen((current) => (event.target.checked ? [...current, visit.id] : current.filter((id) => id !== visit.id)))}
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
        <button type="button" className="button button--secondary button--block" disabled={busy || picked.length === 0} onClick={callOff}>
          {picked.length === 0 ? '先選不用再進場的' : `這 ${picked.length} 次不用再進場`}
        </button>
      </fieldset>
    </details>
  )
}

export default LeftoverPicker
