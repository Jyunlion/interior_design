import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { UninvoicedPayment } from '../api/types.ts'
import CopyInvoiceDetails from './CopyInvoiceDetails.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import MoneyFold from './MoneyFold.tsx'
import { formatDate } from '../lib/format.ts'
import { invoiceCopyText, invoiceInfoSummary } from '../lib/invoiceInfo.ts'
import { installmentLabel } from '../lib/payments.ts'
import { useReceiptNoInput } from '../lib/receiptNo.ts'
import { useGuardedClose, useKeepTyping } from '../lib/unsavedEdits.ts'

function UninvoicedRow({ payment, onFilled }: { payment: UninvoicedPayment; onFilled: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const receiptNo = useReceiptNoInput('', () => setError(''))

  async function save(invoiceNotNeeded: boolean): Promise<boolean> {
    setBusy(true)
    try {
      await api.updatePaymentRecord(payment.paymentId, {
        method: payment.method,
        accountLast5: payment.accountLast5,
        receiptNo: invoiceNotNeeded ? '' : receiptNo.normalized,
        invoiceNotNeeded,
      })
      onFilled()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: receiptNo.normalized, what: `${payment.caseName}的發票號碼`, save: () => save(false) })

  return (
    <li>
      <Link className="group__link" to={`/cases/${payment.caseId}?tab=payments`}>
        <span className="group__main">
          <span className="group__title">
            {payment.caseName}・{installmentLabel(payment)}
          </span>
          <span className="muted">
            {formatDate(payment.paidOn)} 收款{payment.kind === 'advance' && '（代墊款）'}
          </span>
        </span>
        <Money amount={payment.amount} />
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      <form ref={form} className="uninvoiced-fill" onSubmit={submit}>
        <input
          className="input"
          aria-label={`${payment.caseName}・${installmentLabel(payment)} 發票號碼`}
          placeholder="發票號碼，例：AB-12345678"
          {...receiptNo.inputProps}
        />
        <button type="submit" className="button button--secondary button--small" disabled={busy || !receiptNo.normalized}>
          儲存
        </button>
        <button
          type="button"
          className="button button--quiet button--small"
          aria-label={`${payment.caseName}・${installmentLabel(payment)} 不用開發票`}
          disabled={busy}
          onClick={() => void save(true)}
        >
          不用開
        </button>
      </form>
      {receiptNo.hint && <p className="hint">{receiptNo.hint}</p>}
      <div className="row uninvoiced-buyer">
        <span className="muted">
          {payment.invoiceInfo ? invoiceInfoSummary(payment.invoiceInfo, payment.clientName) : '還沒填發票資訊'}
          {payment.invoiceInfo?.source === 'client' && '（業主填寫）'}
        </span>
        <CopyInvoiceDetails
          payment={`${payment.caseName}・${installmentLabel(payment)}`}
          text={invoiceCopyText({ info: payment.invoiceInfo, clientName: payment.clientName, kind: payment.kind, name: payment.name, amount: payment.amount })}
        />
      </div>
      <ErrorText message={error} />
    </li>
  )
}

export type UninvoicedCount = { total: number; ready: number }

type Props = { onAllCount?: (count: UninvoicedCount) => void; onFilled?: (hadInvoiceInfo: boolean) => void; open?: boolean; onOpenChange?: (open: boolean) => void }

function UninvoicedPayments({ onAllCount, onFilled, open, onOpenChange }: Props) {
  const [month, setMonth] = useState('')
  const [payments, setPayments] = useState<UninvoicedPayment[] | null>(null)
  const section = useRef<HTMLElement>(null)
  const showMonth = useGuardedClose(section, setMonth)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    api
      .uninvoicedPayments(month)
      .then((list) => {
        if (current) {
          setPayments(list)
          setError('')
          if (!month) {
            onAllCount?.({ total: list.length, ready: list.filter((p) => p.invoiceInfo).length })
          }
        }
      })
      .catch((failure) => current && setError(errorMessage(failure)))
    return () => {
      current = false
    }
  }, [month, onAllCount])

  function filled(payment: UninvoicedPayment) {
    setPayments((list) => list && list.filter((p) => p.paymentId !== payment.paymentId))
    onFilled?.(Boolean(payment.invoiceInfo))
  }

  return (
    <section ref={section} id="uninvoiced" className="stack" aria-label="還沒開發票">
      <MoneyFold
        title={month ? `${month.replace('-', '/')} 還沒開發票` : '還沒開發票'}
        count={payments?.length ?? 0}
        total={(payments ?? []).reduce((sum, { amount }) => sum + amount, 0)}
        open={open}
        onOpenChange={onOpenChange}
      >
      <label className="field">
        <span>收款月份（不選就是全部）</span>
        <input className="input" type="month" value={month} onChange={(e) => showMonth(/^\d{4}-\d{2}$/.test(e.target.value) ? e.target.value : '')} />
      </label>
      <ErrorText message={error} />
      {payments &&
        (payments.length === 0 ? (
          <p className="empty">{month ? '這個月的收款都填好發票號碼了。' : '每筆收款都填好發票號碼了。'}</p>
        ) : (
          <ul className="group">
            {payments.map((payment) => (
              <UninvoicedRow key={payment.paymentId} payment={payment} onFilled={() => filled(payment)} />
            ))}
          </ul>
        ))}
      </MoneyFold>
    </section>
  )
}

export default UninvoicedPayments
