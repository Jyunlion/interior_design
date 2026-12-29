import { useState } from 'react'
import type { Case, FinishChange } from '../../api/types.ts'
import { finishDelayMessage } from '../../lib/finishNotice.ts'
import { todayInTaipei } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'

function FinishChangeNotice({ caseData, change }: { caseData: Case; change: FinishChange }) {
  const [prepared, setPrepared] = useState<{ token: string; message: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function prepare() {
    setBusy(true)
    setError('')
    try {
      const [link, assignments] = await Promise.all([casePageApi.progressLink(caseData.id), casePageApi.listCaseSchedule(caseData.id)])
      setPrepared({ token: link.token, message: finishDelayMessage(caseData, change, assignments, todayInTaipei()) })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <ErrorText message={error} />
      {prepared ? (
        <ShareActions reveal token={prepared.token} title="延期說明，傳給業主" message={prepared.message} />
      ) : (
        <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void prepare()}>
          {change.toOn > change.fromOn ? '傳延期說明給業主' : '傳提前完工說明給業主'}
        </button>
      )}
    </div>
  )
}

export default FinishChangeNotice
