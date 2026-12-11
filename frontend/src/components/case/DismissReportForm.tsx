import { useState, type FormEvent } from 'react'
import type { TransferReport } from '../../api/types.ts'
import { dismissReasons, maxDismissReasonLength, transferReportSummary } from '../../lib/payments.ts'

type Props = {
  report: TransferReport
  onCancel: () => void
  onDismiss: (reason: string) => Promise<void>
}

function DismissReportForm({ report, onCancel, onDismiss }: Props) {
  const [reason, setReason] = useState('')
  const [sending, setSending] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    try {
      await onDismiss(reason.trim())
    } finally {
      setSending(false)
    }
  }

  return (
    <form className="transfer-report stack" aria-label="刪除匯款回報" onSubmit={handleSubmit}>
      <strong>{transferReportSummary(report)}</strong>
      <span className="hint">選一個原因，業主的付款連結會顯示，業主才知道金額為什麼變回來。</span>
      <div className="chip-row">
        {dismissReasons.map((option) => (
          <button
            key={option}
            type="button"
            className={`chip-link${reason === option ? ' chip-link--active' : ''}`}
            aria-pressed={reason === option}
            onClick={() => setReason(option)}
          >
            {option}
          </button>
        ))}
      </div>
      <input
        className="input"
        aria-label="刪除原因"
        maxLength={maxDismissReasonLength}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="或自己寫原因（選填）"
      />
      <div className="button-row">
        <button type="submit" className="button button--danger button--small" disabled={sending}>
          刪除回報
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

export default DismissReportForm
