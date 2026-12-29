import { useState } from 'react'
import { saveCrewMemo } from '../../api/crewMemo.ts'
import { maxCrewMemo } from '../../lib/crewRecord.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import '../../styles/crew-record.css'
import { errorMessage } from '../../api/request.ts'
import SeenBy from '../SeenBy.tsx'

type Props = { assignmentId: number; crewName: string; initial: string; skipLabel: string; onSaved: (memo: string) => void; onSkip: () => void }

function CrewMemoForm({ assignmentId, crewName, initial, skipLabel, onSaved, onSkip }: Props) {
  const [memo, setMemo] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      const saved = await saveCrewMemo(assignmentId, memo)
      onSaved(saved.memo)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: memo, what: `記${crewName}的一句話`, save: store })

  return (
    <form ref={form} className="crew-memo stack" onSubmit={submit} aria-label={`記一句${crewName}這次做得怎麼樣`}>
      <label className="field">
        <span>
          記一句{crewName}這次做得怎麼樣（選填）
          <SeenBy who="me" />
        </span>
        <input className="input" maxLength={maxCrewMemo} placeholder="例：收邊細、要提早一週約" value={memo} onChange={(event) => setMemo(event.target.value)} />
      </label>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={onSkip}>
          {skipLabel}
        </button>
        <button type="submit" className="button button--primary button--small" disabled={busy || memo.trim() === initial}>
          儲存
        </button>
      </div>
    </form>
  )
}

export default CrewMemoForm
