import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, PaymentMilestone, TransferBatchReceipt } from '../../api/types.ts'
import type { SendTone } from '../../lib/activeSend.ts'
import { formatMoney } from '../../lib/format.ts'
import { batchReceiptMessage, transferBatches, transferReportSummary, type TransferBatch } from '../../lib/payments.ts'
import { formatDay } from '../../lib/schedule.ts'
import ShareActions from '../ShareActions.tsx'

type Props = { caseData: Pick<Case, 'name' | 'clientName'>; milestones: PaymentMilestone[]; onChanged: () => void; onError: (message: string) => void; onRecorded: () => void; lineTone: SendTone }

function TransferBatches({ caseData, milestones, onChanged, onError, onRecorded, lineTone }: Props) {
  const [receipts, setReceipts] = useState<TransferBatchReceipt[]>([])
  const batches = transferBatches(milestones)
  if (batches.length === 0 && receipts.length === 0) {
    return null
  }
  function showReceipts(recorded: TransferBatchReceipt[]) {
    setReceipts(recorded)
    onRecorded()
  }

  return (
    <section className="stack" aria-label="結算單匯款回報">
      {receipts.length > 0 && (
        <div className="transfer-report stack" role="group" aria-label="合併收款確認">
          <ShareActions
            reveal
            message={batchReceiptMessage(caseData, receipts)}
            lineTone={lineTone}
            lineLabel={`傳到 LINE：${receipts.length} 期收款 ${formatMoney(receipts.reduce((sum, { amount }) => sum + amount, 0))}`}
            title={`已記 ${receipts.length} 期收款，傳一則收款確認給業主（含各期收據連結）`}
          />
          <button type="button" className="button button--quiet button--small" onClick={() => setReceipts([])}>
            完成
          </button>
        </div>
      )}
      {batches.map((batch) => (
        <BatchCard key={batch.batchId} batch={batch} onRecorded={showReceipts} onChanged={onChanged} onError={onError} />
      ))}
    </section>
  )
}

type CardProps = { batch: TransferBatch; onRecorded: (receipts: TransferBatchReceipt[]) => void; onChanged: () => void; onError: (message: string) => void }

function BatchCard({ batch, onRecorded, onChanged, onError }: CardProps) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const { report, parts, total } = batch

  async function recordAll() {
    setBusy(true)
    try {
      const result = await api.recordTransferBatch(batch.batchId)
      setConfirming(false)
      onRecorded(result.receipts)
      onError('')
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="transfer-report stack" role="group" aria-label="結算單匯款">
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
        </div>
      )}
    </div>
  )
}

export default TransferBatches
