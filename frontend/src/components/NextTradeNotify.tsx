import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { NextTradeNotice } from '../api/types.ts'
import { crewLabel, nextTradeMessage } from '../lib/schedule.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'

type Props = {
  caseName: string
  notice: NextTradeNotice
}

function NextTradeNotify({ caseName, notice }: Props) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function createLink() {
    setBusy(true)
    try {
      setToken((await api.crewAssignmentLink(notice.assignmentId)).token)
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
        message={nextTradeMessage(caseName, notice, shareUrl(token))}
      />
    )
  }
  return (
    <div className="next-trade">
      <ErrorText message={error} />
      <button type="button" className="button button--line button--small" disabled={busy} onClick={createLink}>
        通知下一個工種：{notice.trade}
      </button>
    </div>
  )
}

export default NextTradeNotify
