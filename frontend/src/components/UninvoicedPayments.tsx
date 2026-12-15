import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { UninvoicedPayment } from '../api/types.ts'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import { formatDate } from '../lib/format.ts'

function UninvoicedRow({ payment, onFilled }: { payment: UninvoicedPayment; onFilled: () => void }) {
  const [receiptNo, setReceiptNo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(invoiceNotNeeded: boolean) {
    setBusy(true)
    try {
      await api.updatePaymentRecord(payment.paymentId, {
        method: payment.method,
        accountLast5: payment.accountLast5,
        receiptNo: invoiceNotNeeded ? '' : receiptNo.trim(),
        invoiceNotNeeded,
      })
      onFilled()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <li>
      <Link className="group__link" to={`/cases/${payment.caseId}?tab=payments`}>
        <span className="group__main">
          <span className="group__title">
            {payment.caseName}・{payment.name}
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
      <form
        className="uninvoiced-fill"
        onSubmit={(event) => {
          event.preventDefault()
          void save(false)
        }}
      >
        <input
          className="input"
          aria-label={`${payment.caseName}・${payment.name} 發票號碼`}
          maxLength={30}
          placeholder="發票號碼，例：AB-12345678"
          value={receiptNo}
          onChange={(e) => {
            setReceiptNo(e.target.value)
            setError('')
          }}
        />
        <button type="submit" className="button button--secondary button--small" disabled={busy || !receiptNo.trim()}>
          儲存
        </button>
        <button
          type="button"
          className="button button--quiet button--small"
          aria-label={`${payment.caseName}・${payment.name} 不用開發票`}
          disabled={busy}
          onClick={() => void save(true)}
        >
          不用開
        </button>
      </form>
      <ErrorText message={error} />
    </li>
  )
}

function UninvoicedPayments() {
  const [month, setMonth] = useState('')
  const [payments, setPayments] = useState<UninvoicedPayment[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    api
      .uninvoicedPayments(month)
      .then((list) => {
        if (current) {
          setPayments(list)
          setError('')
        }
      })
      .catch((failure) => current && setError(errorMessage(failure)))
    return () => {
      current = false
    }
  }, [month])

  function filled(paymentId: number) {
    setPayments((list) => list && list.filter((p) => p.paymentId !== paymentId))
  }

  return (
    <section className="stack" aria-label="還沒開發票">
      <h2 className="section-title">
        還沒開發票 {payments && payments.length > 0 && <span className="badge badge--warning">{payments.length} 筆</span>}{' '}
        <span className="muted">收款越早越上面</span>
      </h2>
      <label className="field">
        <span>收款月份（不選就是全部）</span>
        <input className="input" type="month" value={month} onChange={(e) => setMonth(/^\d{4}-\d{2}$/.test(e.target.value) ? e.target.value : '')} />
      </label>
      <ErrorText message={error} />
      {payments &&
        (payments.length === 0 ? (
          <p className="empty">{month ? '這個月的收款都填好發票號碼了。' : '每筆收款都填好發票號碼了。'}</p>
        ) : (
          <ul className="group">
            {payments.map((payment) => (
              <UninvoicedRow key={payment.paymentId} payment={payment} onFilled={() => filled(payment.paymentId)} />
            ))}
          </ul>
        ))}
    </section>
  )
}

export default UninvoicedPayments
