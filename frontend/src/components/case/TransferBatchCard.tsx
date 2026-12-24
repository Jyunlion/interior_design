import { useState } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { TransferBatchDismissal, TransferBatchReceipt } from '../../api/types.ts'
import { formatMoney, parseMoney } from '../../lib/format.ts'
import { transferReportSummary, type TransferBatch } from '../../lib/payments.ts'
import { formatDay } from '../../lib/schedule.ts'
import { transferBatchAnchor } from '../../lib/sharedTransfer.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import MoneyField from '../MoneyField.tsx'
import DismissReportForm from './DismissReportForm.tsx'

type Props = {
  batch: TransferBatch
  onRecorded: (receipts: TransferBatchReceipt[]) => void
  onDismissed: (dismissal: TransferBatchDismissal) => void
  onError: (message: string) => void
}

type Step = 'review' | 'confirm' | 'correct' | 'dismiss'

function reportedValues({ report, parts }: TransferBatch) {
  return { paidOn: report.transferredOn, accountLast5: report.accountLast5, amounts: parts.map((part) => String(part.report.amount)) }
}

function TransferBatchCard({ batch, onRecorded, onDismissed, onError }: Props) {
  const { report, parts, total } = batch
  const [step, setStep] = useState<Step>('review')
  const [busy, setBusy] = useState(false)
  const reported = reportedValues(batch)
  const [values, setValues] = useState(reported)
  const correcting = step === 'correct'
  const { form } = useKeepTyping<HTMLDivElement>({ value: correcting ? values : reported, saved: reported, what: '匯款回報的更正' })
  const amounts = values.amounts.map((text) => parseMoney(text) ?? 0)
  const corrected = amounts.reduce((sum, amount) => sum + amount, 0)
  const photo = parts.find((part) => part.report.photoId)?.report.photoId

  function backToReview() {
    setValues(reported)
    setStep('review')
  }

  async function record() {
    if (amounts.some((amount) => amount <= 0)) {
      onError('每一期的金額都要大於 0；有一期沒收到時，請刪除回報，再到收到的那期記錄收款')
      return
    }
    if (values.accountLast5 !== '' && values.accountLast5.length !== 5) {
      onError('帳號末五碼要填 5 個數字，或留空')
      return
    }
    setBusy(true)
    try {
      const input = { amount: corrected, paidOn: values.paidOn, accountLast5: values.accountLast5, parts: parts.map((part, index) => ({ reportId: part.report.id, amount: amounts[index] })) }
      onRecorded((await api.recordTransferBatch(batch.batchId, input)).receipts)
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function dismiss(reason: string) {
    try {
      onDismissed(await api.dismissTransferBatch(batch.batchId, reason))
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  if (step === 'dismiss') {
    return <DismissReportForm report={{ ...report, amount: total }} onCancel={backToReview} onDismiss={dismiss} />
  }

  return (
    <div ref={form} id={transferBatchAnchor(batch.batchId)} tabIndex={-1} className="transfer-report stack" role="group" aria-label="一筆匯款付多期">
      <strong>{transferReportSummary({ ...report, amount: total })}</strong>
      <span className="muted">
        匯款日 {formatDay(report.transferredOn)}
        {report.note && `・${report.note}`}
      </span>
      {!correcting && (
        <>
          <span>分到 {parts.length} 期：</span>
          <ul className="payment-history">
            {parts.map((part) => (
              <li key={part.report.id} className="payment-history__row">
                <span>{part.milestoneName}</span>
                <span>{formatMoney(part.report.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {photo && (
        <div className="photo-grid">
          <a href={photoUrl(photo)} target="_blank" rel="noreferrer">
            <img src={thumbUrl(photoUrl(photo))} alt="業主附的轉帳截圖" loading="lazy" />
          </a>
        </div>
      )}
      {correcting && (
        <>
          {parts.map((part, index) => (
            <MoneyField
              key={part.report.id}
              label={part.milestoneName}
              value={values.amounts[index]}
              onChange={(text) => setValues({ ...values, amounts: values.amounts.map((old, at) => (at === index ? text : old)) })}
            />
          ))}
          <div className="grid-2">
            <label className="field">
              <span>收款日</span>
              <input className="input" type="date" value={values.paidOn} onChange={(event) => setValues({ ...values, paidOn: event.target.value })} />
            </label>
            <label className="field">
              <span>帳號末五碼（選填）</span>
              <input
                className="input"
                inputMode="numeric"
                autoComplete="off"
                value={values.accountLast5}
                onChange={(event) => setValues({ ...values, accountLast5: event.target.value.replace(/\D/g, '').slice(0, 5) })}
              />
            </label>
          </div>
        </>
      )}
      {step === 'review' ? (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" onClick={() => setStep('confirm')}>
            全部確認收款
          </button>
          <button type="button" className="button button--danger-text button--small" onClick={() => setStep('dismiss')}>
            回報有誤，刪除
          </button>
        </div>
      ) : (
        <div className="stack">
          <p className="notice notice--warning" role="status">
            確認 {parts.length} 期共 {formatMoney(corrected)} 都已入帳？請先對過存摺或網銀。
          </p>
          {!correcting && (
            <button type="button" className="button button--quiet button--small" onClick={() => setStep('correct')}>
              金額或日期不同
            </button>
          )}
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" disabled={busy} onClick={backToReview}>
              取消
            </button>
            <button type="button" className="button button--primary" disabled={busy} onClick={() => void record()}>
              確定全部收款
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default TransferBatchCard
