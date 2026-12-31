import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'
import type { Case, ClientRefund, ClientRefundMethod, SettlementOverview } from '../api/types.ts'
import ErrorText from './ErrorText.tsx'
import MoneyReading from './MoneyReading.tsx'
import ShareActions from './ShareActions.tsx'
import { formatDate, formatMoney, moneyExample, onlyDigits, parseMoney, todayInTaipei } from '../lib/format.ts'
import { refundMessage } from '../lib/settlement.ts'
import { glideTo } from '../lib/reveal.ts'
import { useSendOnce } from '../lib/sendOnce.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { useRowEditors } from '../lib/useRowEditors.ts'
import RowEditor from './RowEditor.tsx'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'
import { clientRefundsAnchor } from '../lib/casePlaces.ts'
import { refundMethods, refundMethodLabel, refundHowText } from '../lib/refundText.ts'
import SeenBy from './SeenBy.tsx'

type Props = {
  caseData: Pick<Case, 'id' | 'name' | 'clientName'>
  overview: SettlementOverview
  shareToken: string
  onChanged: () => Promise<void> | void
}

const maxRefundNoteLength = 200
const maxRefundReasonLength = 100
const accountLast5Length = 5
const maxInvoiceNoLength = 30

function RefundForm({ caseId, refundable, onRecorded, onAlreadySent, onCancel }: { caseId: number; refundable: number; onRecorded: (refund: ClientRefund) => void; onAlreadySent: () => unknown; onCancel: () => void }) {
  const [amount, setAmount] = useState(String(refundable))
  const [refundedOn, setRefundedOn] = useState(todayInTaipei())
  const [method, setMethod] = useState<ClientRefundMethod>('transfer')
  const [note, setNote] = useState('')
  const [accountLast5, setAccountLast5] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { sendOnce } = useSendOnce(onAlreadySent)
  const parsed = parseMoney(amount)
  const value = parsed ?? 0
  const unreadable = amount.trim() !== '' && (parsed === null || parsed < 0)
  const amountProblem = unreadable ? moneyExample : value > refundable ? `不能超過 ${formatMoney(refundable)}` : ''
  const account = method === 'transfer' ? accountLast5 : ''
  const accountProblem = account !== '' && account.length !== accountLast5Length ? `要剛好 ${accountLast5Length} 位數字` : ''
  const valid = value > 0 && amountProblem === '' && accountProblem === '' && refundedOn !== ''

  async function store(): Promise<boolean> {
    if (!valid) {
      return false
    }
    setSaving(true)
    try {
      const refund = await sendOnce((key) => paymentsApi.createClientRefund(caseId, { refundedOn, amount: value, method, note: note.trim(), accountLast5: account }, key))
      setError('')
      onRecorded(refund)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setSaving(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: [amount, refundedOn, method, note, accountLast5], what: '這筆退款', save: store })

  return (
    <form ref={form} className="stack" aria-label="記錄退款" onSubmit={submit}>
      <label className="field">
        <span>退款金額</span>
        <input
          className="input"
          inputMode="numeric"
          value={amount}
          aria-invalid={amountProblem !== ''}
          onChange={(e) => setAmount(e.target.value)}
        />
        <span className={amountProblem ? 'error-text' : 'hint'}>{amountProblem || `最多 ${formatMoney(refundable)}`}</span>
      </label>
      <MoneyReading text={amount} explained />
      <label className="field">
        <span>退款日期</span>
        <input className="input" type="date" max={todayInTaipei()} value={refundedOn} onChange={(e) => setRefundedOn(e.target.value)} />
      </label>
      <label className="field">
        <span>退款方式</span>
        <select className="input" value={method} onChange={(e) => setMethod(e.target.value as ClientRefundMethod)}>
          {refundMethods.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {method === 'transfer' && (
        <label className="field">
          <span>帳號末五碼（選填）</span>
          <input
            className="input"
            inputMode="numeric"
            maxLength={accountLast5Length}
            value={accountLast5}
            aria-invalid={accountProblem !== ''}
            onChange={(e) => setAccountLast5(onlyDigits(e.target.value).slice(0, accountLast5Length))}
            placeholder="例：12345"
          />
          <span className={accountProblem ? 'error-text' : 'hint'}>{accountProblem || '業主會看到「轉帳退還至末五碼」方便對帳'}</span>
        </label>
      )}
      <label className="field">
        <span>
          備註
          <SeenBy who="me" />
        </span>
        <input className="input" maxLength={maxRefundNoteLength} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：匯到業主中信帳戶" />
      </label>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={!valid || saving}>
          記錄退款
        </button>
        <button type="button" className="button button--quiet" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

function RefundDeleteConfirm({ refund, onDeleted, onCancel }: { refund: ClientRefund; onDeleted: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const { form } = useKeepTyping({ value: reason, what: '刪除原因' })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setDeleting(true)
    try {
      await paymentsApi.deleteClientRefund(refund.id, reason.trim())
      onDeleted()
    } catch (failure) {
      setError(errorMessage(failure))
      setDeleting(false)
    }
  }

  return (
    <form ref={form} className="payment-delete stack" aria-label="刪除這筆退款" onSubmit={handleSubmit}>
      <strong>
        刪除 {formatDate(refund.refundedOn)} 退的 {formatMoney(refund.amount)}？
      </strong>
      <span className="hint">刪除後結算單會恢復成未退。</span>
      <input
        className="input"
        aria-label="刪除原因"
        maxLength={maxRefundReasonLength}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="原因（選填），例：金額打錯"
      />
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--danger button--small" disabled={deleting}>
          確認刪除
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

function RefundInvoiceForm({ refund, invoiceNumbers, onSaved, onCancel }: { refund: ClientRefund; invoiceNumbers: string[]; onSaved: () => void; onCancel: () => void }) {
  const [creditNoteNo, setCreditNoteNo] = useState(refund.creditNoteNo ?? '')
  const [originalInvoiceNo, setOriginalInvoiceNo] = useState(refund.originalInvoiceNo ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [opened] = useState({ creditNoteNo: refund.creditNoteNo ?? '', originalInvoiceNo: refund.originalInvoiceNo ?? '' })

  async function store(input: typeof opened): Promise<boolean> {
    setSaving(true)
    try {
      await paymentsApi.updateClientRefundInvoice(refund.id, input)
      onSaved()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setSaving(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({
    value: { creditNoteNo, originalInvoiceNo },
    what: `${formatDate(refund.refundedOn)} 退款的折讓單號`,
    save: () => store({ creditNoteNo: creditNoteNo.trim(), originalInvoiceNo: originalInvoiceNo.trim() }),
    undo: () => store(opened),
  })

  return (
    <form ref={form} className="payment-delete stack" aria-label="折讓證明與原發票" onSubmit={submit}>
      <label className="field">
        <span>折讓證明單號</span>
        <input className="input" maxLength={maxInvoiceNoLength} value={creditNoteNo} onChange={(e) => setCreditNoteNo(e.target.value)} />
      </label>
      <label className="field">
        <span>原發票號碼</span>
        <input className="input" maxLength={maxInvoiceNoLength} value={originalInvoiceNo} onChange={(e) => setOriginalInvoiceNo(e.target.value)} placeholder="例：AB-12345678" />
      </label>
      {invoiceNumbers.length > 0 && (
        <div className="chip-row" role="group" aria-label="本案發票號碼">
          {invoiceNumbers.map((number) => (
            <button key={number} type="button" className={`chip-link${number === originalInvoiceNo ? ' chip-link--active' : ''}`} onClick={() => setOriginalInvoiceNo(number)}>
              {number}
            </button>
          ))}
        </div>
      )}
      <span className="hint">只有你看得到。</span>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary button--small" disabled={saving}>
          儲存
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

function ClientRefunds({ caseData, overview, shareToken, onChanged }: Props) {
  const [adding, setAdding] = useState(false)
  const [notifyId, setNotifyId] = useState<number | null>(null)
  const deleting = useRowEditors()
  const rows = useRowEditors()
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${clientRefundsAnchor}`
  const refunds = overview.refunds ?? []
  const deleted = overview.deletedRefunds ?? []
  const refundable = overview.refundable ?? 0
  const shown = refundable > 0 || refunds.length > 0 || deleted.length > 0

  useEffect(() => {
    if (targeted && shown) {
      glideTo(section.current, { block: 'start' })
    }
  }, [targeted, shown])

  if (refundable === 0 && refunds.length === 0 && deleted.length === 0) {
    return null
  }
  const notifying = refunds.find((refund) => refund.id === notifyId)

  async function recorded(refund: ClientRefund) {
    setAdding(false)
    await onChanged()
    setNotifyId(refund.id)
  }

  async function invoiceSaved(id: number) {
    rows.close(id)
    await onChanged()
  }

  async function removed(id: number) {
    deleting.close(id)
    setNotifyId(null)
    await onChanged()
  }

  return (
    <section ref={section} id={clientRefundsAnchor} className="card stack" aria-label="退款給業主">
      <h2 className="section-title">退款給業主</h2>
      {refundable > 0 ? (
        <p>
          溢收還有 <strong className="money">{formatMoney(refundable)}</strong> 沒退
        </p>
      ) : (
        refunds.length > 0 && <p className="notice">溢收已全數退還</p>
      )}
      {refundable > 0 && !adding && (
        <button type="button" className="button button--secondary" onClick={() => setAdding(true)}>
          ＋ 記錄退款
        </button>
      )}
      {adding && <RefundForm caseId={caseData.id} refundable={refundable} onRecorded={(refund) => void recorded(refund)} onAlreadySent={onChanged} onCancel={() => setAdding(false)} />}
      {notifying && (
        <ShareActions
          reveal
          token={shareToken || undefined}
          title="傳 LINE 告訴業主已退款"
          message={refundMessage(caseData, notifying, refundable, shareToken !== '')}
          previewLabel="預覽結算單"
        />
      )}
      {refunds.length > 0 && (
        <ul className="group" aria-label="已退款">
          {refunds.map((refund) =>
            deleting.isOpen(refund.id) ? (
              <li key={refund.id}>
                <RowEditor rows={deleting} row={refund.id}>
                  <RefundDeleteConfirm refund={refund} onDeleted={() => void removed(refund.id)} onCancel={() => deleting.close(refund.id)} />
                </RowEditor>
              </li>
            ) : rows.isOpen(refund.id) ? (
              <li key={refund.id}>
                <RowEditor rows={rows} row={refund.id}>
                  <RefundInvoiceForm refund={refund} invoiceNumbers={overview.invoiceNumbers ?? []} onSaved={() => void invoiceSaved(refund.id)} onCancel={() => rows.close(refund.id)} />
                </RowEditor>
              </li>
            ) : (
              <li key={refund.id} className="stack">
                <span className="group__main">
                  <span className="group__title">
                    {formatDate(refund.refundedOn)} {refundHowText(refund)} <span className="money">{formatMoney(refund.amount)}</span>
                  </span>
                  {refund.note && <span className="muted">{refund.note}</span>}
                  {refund.creditNoteNo && <span className="muted">折讓證明單號 {refund.creditNoteNo}</span>}
                  {refund.originalInvoiceNo && <span className="muted">原發票 {refund.originalInvoiceNo}</span>}
                </span>
                <div className="button-row">
                  <button type="button" className="button button--secondary button--small" onClick={() => rows.open(refund.id)}>
                    {refund.creditNoteNo || refund.originalInvoiceNo ? '改折讓單號' : '記折讓單號'}
                  </button>
                  <button type="button" className="button button--secondary button--small" onClick={() => setNotifyId(refund.id)}>
                    LINE 通知業主
                  </button>
                  <button type="button" className="button button--quiet button--small" onClick={() => deleting.open(refund.id)}>
                    刪除
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
      {deleted.length > 0 && (
        <details className="payment-deleted">
          <summary>已刪除的退款 {deleted.length} 筆</summary>
          <ul>
            {deleted.map((refund) => (
              <li key={refund.id}>
                {formatDate(refund.refundedOn)} {refundMethodLabel(refund.method)} {formatMoney(refund.amount)}・{formatDate(refund.deletedAt)} 刪除
                {refund.reason && `（${refund.reason}）`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

export default ClientRefunds
