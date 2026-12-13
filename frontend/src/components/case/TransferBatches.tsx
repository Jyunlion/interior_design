import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { PaymentMilestone } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { transferBatches, transferReportSummary, type TransferBatch } from '../../lib/payments.ts'
import { formatDay } from '../../lib/schedule.ts'

type Props = { milestones: PaymentMilestone[]; onChanged: () => void; onError: (message: string) => void }

function TransferBatches({ milestones, onChanged, onError }: Props) {
  const batches = transferBatches(milestones)
  if (batches.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="結算單匯款回報">
      {batches.map((batch) => (
        <BatchCard key={batch.batchId} batch={batch} onChanged={onChanged} onError={onError} />
      ))}
    </section>
  )
}

function BatchCard({ batch, onChanged, onError }: { batch: TransferBatch; onChanged: () => void; onError: (message: string) => void }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const { report, parts, total } = batch

  async function recordAll() {
    setBusy(true)
    try {
      await api.recordTransferBatch(batch.batchId)
      setConfirming(false)
      onError('')
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="transfer-report stack" aria-label="結算單匯款">
      <strong>{transferReportSummary({ ...report, amount: total }, '回報結算單匯款')}</strong>
      <span className="muted">
        匯款日 {formatDay(report.transferredOn)}
        {report.note && `・${report.note}`}
      </span>
      <span>分到 {parts.length} 期：</span>
      <ul className="payment-history">
        {parts.map((part) => (
          <li key={part.report.id} className="payment-history__row">
            <span>{part.milestoneName}</span>
            <span>{formatMoney(part.report.amount)}</span>
          </li>
        ))}
      </ul>
      {confirming ? (
        <div className="stack">
          <p className="notice notice--warning" role="status">
            確認 {parts.length} 期共 {formatMoney(total)} 都已入帳？請先對過存摺或網銀。每期會照回報的金額與匯款日各記一筆收款。
          </p>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => setConfirming(false)}>
              取消
            </button>
            <button type="button" className="button button--primary" disabled={busy} onClick={() => void recordAll()}>
              確定全部收款
            </button>
          </div>
        </div>
      ) : (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" onClick={() => setConfirming(true)}>
            全部確認收款
          </button>
          <span className="hint">也可以在下面各期分別確認</span>
        </div>
      )}
    </div>
  )
}

export default TransferBatches
