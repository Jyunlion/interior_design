import { useEffect, useState } from 'react'
import type { CoverHold, CrewDrawingNames, NextTradeNotice } from '../api/types.ts'
import { crewLabel, nextTradeMessage } from '../lib/schedule.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import MissingPhotosAsk from './MissingPhotosAsk.tsx'
import ShareActions from './ShareActions.tsx'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  caseId: number
  caseName: string
  notice: NextTradeNotice
  quiet?: boolean
  onChanged?: () => void
}

type CheckedHolds = { seen: string; holds: CoverHold[] }

function NextTradeNotify({ caseId, caseName, notice, quiet = false, onChanged }: Props) {
  const [token, setToken] = useState('')
  const [drawings, setDrawings] = useState<CrewDrawingNames>({})
  const [checked, setChecked] = useState<CheckedHolds | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const { assignmentId } = notice
  const missing = notice.photosMissing ?? []
  const seen = JSON.stringify([missing, notice.coverHolds ?? []])
  const holds = checked?.seen === seen ? checked.holds : (notice.coverHolds ?? [])

  useEffect(() => {
    if (!token) {
      return
    }
    function recheck() {
      if (document.visibilityState === 'visible') {
        casePageApi
          .crewAssignmentLink(assignmentId)
          .then((link) => setChecked({ seen, holds: link.coverHolds ?? [] }))
          .catch(() => undefined)
      }
    }
    document.addEventListener('visibilitychange', recheck)
    return () => document.removeEventListener('visibilitychange', recheck)
  }, [token, assignmentId, seen])

  async function createLink() {
    setAsking(false)
    setBusy(true)
    try {
      const link = await casePageApi.crewAssignmentLink(assignmentId)
      setChecked({ seen, holds: link.coverHolds ?? [] })
      setDrawings(link)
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
        message={nextTradeMessage(caseName, notice, shareUrl(token), holds, drawings)}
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
        onAsked={onChanged}
        onCancel={() => setAsking(false)}
      />
    )
  }
  return (
    <div className="next-trade">
      <ErrorText message={error} />
      <button type="button" className={`button ${quiet ? 'button--secondary' : 'button--primary'} button--small`} disabled={busy} onClick={() => (missing.length > 0 ? setAsking(true) : void createLink())}>
        通知下一個工種：{notice.trade}
      </button>
    </div>
  )
}

export default NextTradeNotify
