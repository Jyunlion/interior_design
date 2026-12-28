import { useState } from 'react'
import type { Selection, ShareView } from '../../api/types.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { canTakeBack, takeBackBlockedText } from '../../lib/selections.ts'
import { useSignerName } from '../../lib/signerName.ts'
import ConfirmForm from './ConfirmForm.tsx'
import { shareApi } from '../../api/share.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Props = { token: string; selection: Selection; onTakenBack: (view: ShareView) => void }

function TakeBackAnswer({ token, selection, onTakenBack }: Props) {
  const [asking, setAsking] = useState(false)
  const [signer] = useSignerName()
  if (!canTakeBack(selection)) {
    const reason = takeBackBlockedText(selection)
    return reason ? <p className="muted no-print">{reason}</p> : null
  }
  if (!asking) {
    return (
      <div className="selection-take-back no-print">
        <span className="muted">
          {selection.inPersonAt ? '不是這個？' : '按錯了？'}
          {formatShortDateTime(selection.takeBackUntil ?? '')} 前可以{selection.inPersonAt ? '改選' : '收回'}。
        </span>
        <button type="button" className="button button--secondary button--small" aria-label={`${selection.inPersonAt ? '我要改選' : '收回這個回覆'}：${selectionTitle(selection)}`} onClick={() => setAsking(true)}>
          {selection.inPersonAt ? '我要改選' : '收回這個回覆'}
        </button>
      </div>
    )
  }
  return (
    <div className="stack no-print">
      <ConfirmForm
        initialName={signer || selection.confirmedBy || selection.rejectedBy}
        label="確定收回"
        hint="收回後這一項變回還沒回覆，您可以重新選。設計師會看到您收回過。"
        onConfirm={(name) => shareApi.takeBackSelection(token, selection.id, { name })}
        onUpdated={onTakenBack}
      />
      <button type="button" className="button button--quiet button--small" onClick={() => setAsking(false)}>
        先不收回
      </button>
    </div>
  )
}

export default TakeBackAnswer
