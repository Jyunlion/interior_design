import { useState } from 'react'
import type { Case, PaymentMilestone, TransferBatchDismissal, TransferBatchReceipt } from '../../api/types.ts'
import type { SendTone } from '../../lib/activeSend.ts'
import { formatMoney } from '../../lib/format.ts'
import { batchReceiptMessage, dismissedReportMessage, transferBatches } from '../../lib/payments.ts'
import ShareActions from '../ShareActions.tsx'
import TransferBatchCard from './TransferBatchCard.tsx'

type Props = { caseData: Pick<Case, 'name' | 'clientName'>; milestones: PaymentMilestone[]; onChanged: () => void; onError: (message: string) => void; onReply: () => void; lineTone: SendTone }

function TransferBatches({ caseData, milestones, onChanged, onError, onReply, lineTone }: Props) {
  const [receipts, setReceipts] = useState<TransferBatchReceipt[]>([])
  const [dismissal, setDismissal] = useState<TransferBatchDismissal | null>(null)
  const batches = transferBatches(milestones)
  if (batches.length === 0 && receipts.length === 0 && !dismissal) {
    return null
  }

  function settled() {
    onReply()
    onError('')
    onChanged()
  }

  return (
    <section className="stack" aria-label="一次匯多期的回報">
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
      {dismissal?.shareToken && (
        <div className="transfer-report stack" role="group" aria-label="回報已刪除">
          <ShareActions
            reveal
            token={dismissal.shareToken}
            message={dismissedReportMessage(caseData, { name: dismissal.names.join('、') }, dismissal.report)}
            title="回報已刪除，傳 LINE 告訴業主"
            lineTone={lineTone}
            lineLabel={`傳到 LINE：回報的 ${formatMoney(dismissal.report.amount)}`}
          />
          <button type="button" className="button button--quiet button--small" onClick={() => setDismissal(null)}>
            不用通知
          </button>
        </div>
      )}
      {batches.map((batch) => (
        <TransferBatchCard
          key={`${batch.batchId}-${batch.parts.length}-${batch.total}`}
          batch={batch}
          onRecorded={(recorded) => {
            setReceipts(recorded)
            setDismissal(null)
            settled()
          }}
          onDismissed={(removed) => {
            setDismissal(removed)
            setReceipts([])
            settled()
          }}
          onError={onError}
        />
      ))}
    </section>
  )
}

export default TransferBatches
