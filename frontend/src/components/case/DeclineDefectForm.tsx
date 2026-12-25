import { useState } from 'react'
import { declineReasons, maxDeclineReply } from '../../lib/defectAnswers.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

type Props = { what: string; onCancel: () => void; onDecline: (reply: string) => Promise<boolean> }

function DeclineDefectForm({ what, onCancel, onDecline }: Props) {
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const { form } = useKeepTyping<HTMLDivElement>({ value: reply, what: '不收的原因' })

  async function send() {
    setSending(true)
    await onDecline(reply.trim())
    setSending(false)
  }

  return (
    <div ref={form} className="stack" role="group" aria-label={`不收：${what}`}>
      <div className="chip-row">
        {declineReasons.map((reason) => (
          <button key={reason} type="button" className={`chip-link${reply === reason ? ' chip-link--active' : ''}`} aria-pressed={reply === reason} onClick={() => setReply(reason)}>
            {reason}
          </button>
        ))}
      </div>
      <label className="field">
        <span>跟業主說原因（業主會看到）</span>
        <textarea className="input" rows={2} maxLength={maxDeclineReply} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="例：這是木紋的自然色差，不影響使用" />
      </label>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={onCancel}>
          取消
        </button>
        <button type="button" className="button button--primary button--small" disabled={sending || reply.trim() === ''} onClick={() => void send()}>
          回覆業主
        </button>
      </div>
    </div>
  )
}

export default DeclineDefectForm
