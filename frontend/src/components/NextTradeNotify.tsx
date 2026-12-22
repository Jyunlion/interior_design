import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CoverHold, NextTradeNotice } from '../api/types.ts'
import { crewLabel, nextTradeMessage } from '../lib/schedule.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import MissingPhotosAsk from './MissingPhotosAsk.tsx'
import ShareActions from './ShareActions.tsx'

type Props = {
  caseId: number
  caseName: string
  notice: NextTradeNotice
  onChanged?: () => void
}

function NextTradeNotify({ caseId, caseName, notice, onChanged }: Props) {
  const [token, setToken] = useState('')
  const [holds, setHolds] = useState<CoverHold[]>([])
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const missing = notice.photosMissing ?? []

  async function createLink() {
    setAsking(false)
    setBusy(true)
    try {
      const link = await api.crewAssignmentLink(notice.assignmentId)
      setHolds(link.coverHolds ?? [])
      setToken(link.token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  if (token) {
    return (
      <ShareActions
        reveal
        token={token}
        title={`傳給下一個工種：${crewLabel(notice)}`}
        previewLabel="預覽師傅畫面"
        message={nextTradeMessage(caseName, notice, shareUrl(token), holds)}
      />
    )
  }
  if (asking && missing.length > 0) {
    return (
      <MissingPhotosAsk
        crew={{ id: notice.doneAssignmentId ?? 0, caseId, caseName, trade: notice.doneTrade, crewName: notice.doneCrewName ?? '' }}
        items={missing}
        proceedLabel="仍要通知"
        cancelLabel="先不通知"
        onProceed={() => void createLink()}
        onWaived={() => {
          onChanged?.()
          void createLink()
        }}
        onCancel={() => setAsking(false)}
      />
    )
  }
  return (
    <div className="next-trade">
      <ErrorText message={error} />
      <button type="button" className="button button--line button--small" disabled={busy} onClick={() => (missing.length > 0 ? setAsking(true) : void createLink())}>
        通知下一個工種：{notice.trade}
      </button>
    </div>
  )
}

export default NextTradeNotify
