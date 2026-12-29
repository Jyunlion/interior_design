import { useState } from 'react'
import type { Case, Selection } from '../../api/types.ts'
import { selectionMessage } from '../../lib/clientMessages.ts'
import { selectionAnchor } from '../../lib/selections.ts'
import { useGuardedSend } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import type { Run } from './SelectionTradeEditor.tsx'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'

function SendSelection({ caseData, title, options, run }: { caseData: Case; title: string; options: Selection[]; run: Run }) {
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [first] = options

  const open = useGuardedSend(async () => {
    try {
      setToken((await selectionsApi.selectionsLink(caseData.id)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  if (token) {
    return (
      <ShareActions
        reveal
        token={token}
        place={selectionAnchor(first.id)}
        title={`只請業主選「${title}」`}
        message={selectionMessage(caseData, title, options.length, first.decision?.by)}
        onShared={() => void run(() => selectionsApi.recordSelectionAsked(first.id))}
        onClose={() => setToken('')}
        extra={<p className="hint">連結打開就停在這一項，其他選材排在同一頁。</p>}
      />
    )
  }
  return (
    <>
      <ErrorText message={error} />
      <button type="button" className={`button button--block ${options.every(({ unasked }) => unasked) ? 'button--primary' : 'button--secondary'}`} onClick={() => open()}>
        只傳這一項給業主
      </button>
    </>
  )
}

export default SendSelection
