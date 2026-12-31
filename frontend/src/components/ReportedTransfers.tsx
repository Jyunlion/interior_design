import { useState } from 'react'
import { Link } from 'react-router'
import { photoUrl } from '../api/fileUrls.ts'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'
import { installmentPath } from '../lib/casePlaces.ts'
import { formatDay } from '../lib/dateText.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { checkBankText, transferReportSummary } from '../lib/payments.ts'
import type { ReportedTransfer } from '../lib/reportedTransfers.ts'
import { useSendOnce } from '../lib/sendOnce.ts'
import ErrorText from './ErrorText.tsx'
import PhotoLinks from './PhotoLinks.tsx'

function recordAsReported({ report, amount, batch }: ReportedTransfer, key: string): Promise<unknown> {
  const { transferredOn: paidOn, accountLast5 } = report
  if (batch) {
    return paymentsApi.recordTransferBatch(batch.batchId, { amount, paidOn, accountLast5, parts: batch.parts.map((part) => ({ reportId: part.report.id, amount: part.report.amount })) })
  }
  return paymentsApi.recordTransferReport(report.id, { paidAmount: amount, paidOn, receiptNo: '', method: 'transfer', accountLast5 }, key)
}

type CardProps = { caseId: number; transfer: ReportedTransfer; onRecorded: () => void }

function ReportedTransferCard({ caseId, transfer, onRecorded }: CardProps) {
  const { report, amount, batch, milestoneId } = transfer
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { sendOnce } = useSendOnce()
  const photo = batch ? batch.parts.find((part) => part.report.photoId)?.report.photoId : report.photoId

  async function record() {
    setBusy(true)
    try {
      await sendOnce((key) => recordAsReported(transfer, key))
      onRecorded()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <li className="transfer-report stack">
      <strong>{transferReportSummary({ ...report, amount })}</strong>
      <span className="muted">
        匯款日 {formatDay(report.transferredOn)}
        {batch && `・${batch.parts.map((part) => part.milestoneName).join('、')}`}
        {report.note && `・${report.note}`}
      </span>
      {photo && <PhotoLinks ids={[photo]} srcFor={photoUrl} alt="業主附的轉帳截圖" />}
      <span>{checkBankText({ ...report, amount })}</span>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void record()}>
          {busy ? '處理中…' : `確認收款 ${unbrokenMoney(amount)}`}
        </button>
        <Link className="button button--quiet button--small" to={installmentPath(caseId, milestoneId)}>
          金額不同或回報有誤 ›
        </Link>
      </div>
    </li>
  )
}

type Props = { caseId: number; transfers: ReportedTransfer[]; onRecorded: () => void }

function ReportedTransfers({ caseId, transfers, onRecorded }: Props) {
  if (transfers.length === 0) {
    return null
  }
  return (
    <ul className="reported-transfers stack" aria-label="業主說已經匯款，還沒確認">
      {transfers.map((transfer) => (
        <ReportedTransferCard key={transfer.key} caseId={caseId} transfer={transfer} onRecorded={onRecorded} />
      ))}
    </ul>
  )
}

export default ReportedTransfers
