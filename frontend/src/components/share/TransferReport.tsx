import { useState, type FormEvent } from 'react'
import type { PaymentMilestone, ShareOtherDue, ShareView } from '../../api/types.ts'
import { onlyDigits, unbrokenMoney, wholeAmounts, parseMoney, todayInTaipei } from '../../lib/format.ts'
import { useReloadWhenChanged, useSharedSendOnce } from '../../lib/sharedPage.ts'
import { maxPendingReports, openTransferBills, sharedTransferText, splitTransfer, totalDue, type TransferBill } from '../../lib/transferBills.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { TransferChoice, TransferSplit } from './TransferBills.tsx'
import { shareApi } from '../../api/share.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { reportedTransferTotal, paymentShortfall, suggestedTransferAmount, transferPendingText } from '../../lib/paymentText.ts'

const maxNote = 200
const maxPhotos = 1

type TransferReportProps = { token: string; payment: PaymentMilestone; otherDue?: ShareOtherDue; onUpdated: (view: ShareView) => void }

type TransferFormProps = { token: string; limit: number; suggested: number; bills?: TransferBill[]; thisBillId?: number; onUpdated: (view: ShareView, reported: number) => void; onCancel: () => void }

export function TransferForm({ token, limit: shortfall, suggested, bills = [], thisBillId, onUpdated, onCancel }: TransferFormProps) {
  const [amount, setAmount] = useState(String(suggested))
  const [transferredOn, setTransferredOn] = useState(todayInTaipei())
  const [accountLast5, setAccountLast5] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [photosPending, setPhotosPending] = useState(0)
  const reloadWhenChanged = useReloadWhenChanged()
  const sendOnce = useSharedSendOnce()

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
    const parts = splitTransfer(bills, value).filter((part) => part.amount > 0)
    const split = parts.length > 1 || parts.some(({ id }) => id !== thisBillId)
    try {
      const report = { amount: value, transferredOn, accountLast5, note: note.trim(), photoIds, bills: split ? parts.map(({ id, amount: share }) => ({ milestoneId: id, amount: share })) : [] }
      const view = await sendOnce((key) => shareApi.reportTransfer(token, report, key))
      onUpdated(view, value)
    } catch (failure) {
      await reloadWhenChanged(failure)
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack no-print" aria-label="回報匯款" onSubmit={handleSubmit}>
      <h2>回報匯款</h2>
      {bills.length > 1 && <TransferChoice bills={bills} thisBillId={thisBillId} amount={parseMoney(amount)} onChoose={(chosen) => setAmount(String(chosen))} />}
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
      {bills.some(({ id }) => id !== thisBillId) && <TransferSplit bills={bills} amount={parseMoney(amount)} />}
      <label className="field">
        <span>您的帳號末五碼（選填）</span>
        <input
          className="input"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          value={accountLast5}
          onChange={(e) => setAccountLast5(onlyDigits(e.target.value).slice(0, 5))}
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
          upload={(file) => shareApi.uploadTransferPhoto(token, file)}
          srcFor={(id) => sharePhotoUrl(token, id)}
          photoIds={photoIds}
          onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxPhotos))}
          full={photoIds.length >= maxPhotos}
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

function TransferReport({ token, payment, otherDue, onUpdated }: TransferReportProps) {
  const [writing, setWriting] = useState<'rest' | 'again' | null>(null)
  const [justReported, setJustReported] = useState(0)
  const reports = payment.transferReports ?? []
  const stillOwed = reportedTransferTotal(payment) < paymentShortfall(payment)
  const awaiting = payment.status !== 'paid' && payment.requestedAt !== null
  const bills = openTransferBills(payment, otherDue)
  const othersOnly = bills.length > 0 && bills[0].id !== payment.id
  if (writing) {
    const chosen = writing === 'rest' ? bills : []
    const acrossBills = chosen.length > 1 || (chosen.length === 1 && othersOnly)
    return (
      <TransferForm
        token={token}
        limit={acrossBills ? totalDue(chosen) : paymentShortfall(payment)}
        suggested={acrossBills ? totalDue(chosen) : suggestedTransferAmount(payment)}
        bills={chosen}
        thisBillId={payment.id}
        onCancel={() => setWriting(null)}
        onUpdated={(view, reported) => {
          setWriting(null)
          setJustReported(reported)
          onUpdated(view)
        }}
      />
    )
  }
  return (
    <div className="stack no-print">
      {!awaiting && justReported > 0 && (
        <p className="notice" role="status">
          {wholeAmounts(transferPendingText(justReported))}
        </p>
      )}
      {(othersOnly || (awaiting && reports.length === 0)) && (
        <button type="button" className="button button--primary" onClick={() => setWriting('rest')}>
          {payment.dismissedReport && !othersOnly ? '重新回報（可附轉帳截圖）' : '我已匯款'}
        </button>
      )}
      {awaiting && reports.length > 0 && reports.length < maxPendingReports && (stillOwed || !sharedTransferText(reports)) && (
        <button type="button" className={`button button--quiet${stillOwed ? '' : ' button--small'}`} onClick={() => setWriting(stillOwed ? 'rest' : 'again')}>
          {stillOwed ? '還有另一筆匯款要回報' : '填錯了？再回報一次'}
        </button>
      )}
    </div>
  )
}

export default TransferReport
