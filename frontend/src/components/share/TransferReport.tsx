import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl } from '../../api/client.ts'
import type { PaymentMilestone, ShareView } from '../../api/types.ts'
import { unbrokenMoney, parseMoney, todayInTaipei } from '../../lib/format.ts'
import { paymentShortfall, suggestedTransferAmount } from '../../lib/payments.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import PhotoUploader from '../PhotoUploader.tsx'

const maxPendingReports = 3
const maxNote = 200
const maxPhotos = 1

type TransferReportProps = { token: string; payment: PaymentMilestone; onUpdated: (view: ShareView) => void }

type TransferFormProps = { token: string; limit: number; suggested: number; onUpdated: (view: ShareView) => void; onCancel: () => void }

export function TransferForm({ token, limit: shortfall, suggested, onUpdated, onCancel }: TransferFormProps) {
  const [amount, setAmount] = useState(String(suggested))
  const [transferredOn, setTransferredOn] = useState(todayInTaipei())
  const [accountLast5, setAccountLast5] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [photosPending, setPhotosPending] = useState(0)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const value = parseMoney(amount)
    if (value === null || value <= 0 || value > shortfall) {
      setError(`匯款金額請填 1 元到 ${unbrokenMoney(shortfall)}`)
      return
    }
    if (accountLast5 !== '' && accountLast5.length !== 5) {
      setError('帳號末五碼請填 5 位數字，或留空')
      return
    }
    setBusy(true)
    try {
      onUpdated(await api.reportTransfer(token, { amount: value, transferredOn, accountLast5, note: note.trim(), photoIds }))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack no-print" aria-label="回報匯款" onSubmit={handleSubmit}>
      <h2>回報匯款</h2>
      <div className="grid-2">
        <label className="field">
          <span>匯款金額</span>
          <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="field">
          <span>匯款日期</span>
          <input className="input" type="date" max={todayInTaipei()} value={transferredOn} onChange={(e) => setTransferredOn(e.target.value)} />
        </label>
      </div>
      <MoneyReading text={amount} />
      <label className="field">
        <span>您的帳號末五碼（選填）</span>
        <input
          className="input"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          value={accountLast5}
          onChange={(e) => setAccountLast5(e.target.value.replace(/\D/g, '').slice(0, 5))}
          placeholder="例：12345"
        />
      </label>
      <label className="field">
        <span>備註（選填）</span>
        <input className="input" maxLength={maxNote} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：用太太的帳戶匯" />
      </label>
      <div className="field">
        <span>轉帳截圖（選填）</span>
        <PhotoUploader
          onPendingChange={setPhotosPending}
          upload={(file) => api.uploadTransferPhoto(token, file)}
          srcFor={(id) => sharePhotoUrl(token, id)}
          photoIds={photoIds}
          onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxPhotos))}
          disabled={photoIds.length >= maxPhotos}
          addLabel="拍照或選截圖"
          alt="轉帳截圖"
        />
      </div>
      <ErrorText message={error} />
      <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
        送出匯款回報
      </button>
      <button type="button" className="button button--quiet" onClick={onCancel}>
        取消
      </button>
    </form>
  )
}

function TransferReport({ token, payment, onUpdated }: TransferReportProps) {
  const [writing, setWriting] = useState(false)
  const reports = payment.transferReports ?? []
  if (payment.status === 'paid' || !payment.requestedAt) {
    return null
  }
  if (writing) {
    return (
      <TransferForm
        token={token}
        limit={paymentShortfall(payment)}
        suggested={suggestedTransferAmount(payment)}
        onCancel={() => setWriting(false)}
        onUpdated={(view) => {
          setWriting(false)
          onUpdated(view)
        }}
      />
    )
  }
  return (
    <div className="stack no-print">
      {reports.length === 0 ? (
        <button type="button" className="button button--primary" onClick={() => setWriting(true)}>
          {payment.dismissedReport ? '重新回報（可附轉帳截圖）' : '我已匯款'}
        </button>
      ) : (
        reports.length < maxPendingReports && (
          <button type="button" className="button button--quiet" onClick={() => setWriting(true)}>
            還有另一筆匯款要回報
          </button>
        )
      )}
    </div>
  )
}

export default TransferReport
