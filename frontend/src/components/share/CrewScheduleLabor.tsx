import { useState } from 'react'
import type { CrewScheduleLabor as Labor } from '../../api/types.ts'
import ErrorText from '../ErrorText.tsx'
import LaborStepper from './LaborStepper.tsx'
import { errorMessage } from '../../api/request.ts'

type Props = { labor: Labor; crewName: string; onReport: (workers: number) => Promise<void> }

function CrewScheduleLabor({ labor, crewName, onReport }: Props) {
  const [workers, setWorkers] = useState(labor.todayWorkers || 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (labor.designerSet) {
    return (
      <div className="stack crew-labor no-print" role="group" aria-label="今天出工">
        <p>
          設計師已記今天出工 <strong>{labor.todayWorkers} 人</strong>
        </p>
        <p className="hint">人數不對請直接 LINE 設計師。</p>
      </div>
    )
  }

  async function handleReport() {
    setBusy(true)
    try {
      await onReport(workers)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const reported = labor.todayWorkers > 0
  return (
    <div className="stack crew-labor no-print" role="group" aria-label="今天出工">
      <p>{reported ? <>今天已回報 <strong>{labor.todayWorkers} 人</strong></> : '今天出工幾人？'}</p>
      <LaborStepper workers={workers} onChange={setWorkers} />
      <ErrorText message={error} />
      <button type="button" className="button button--primary button--block button--large" disabled={busy} onClick={handleReport}>
        {reported ? `今天改成 ${workers} 人` : `回報今天出工 ${workers} 人`}
      </button>
      <p className="hint">會以「{crewName}」回報；更早的日子請打開進場連結。</p>
    </div>
  )
}

export default CrewScheduleLabor
