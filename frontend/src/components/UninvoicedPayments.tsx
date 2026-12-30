import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { UninvoicedPayment } from '../api/types.ts'
import CopyInvoiceDetails from './CopyInvoiceDetails.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import MoneyFold from './MoneyFold.tsx'
import PeriodStepper from './PeriodStepper.tsx'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { invoiceCopyText, invoiceInfoSummary } from '../lib/invoiceInfo.ts'
import { useReceiptNoInput } from '../lib/receiptNo.ts'
import { monthChoices, type PeriodChoice } from '../lib/reportPeriods.ts'
import { gridAction } from '../lib/gridKeys.ts'
import { isWideScreen } from '../lib/useWideScreen.ts'
import { useGuardedClose, useKeepTyping } from '../lib/unsavedEdits.ts'
import { reportsApi } from '../api/reports.ts'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'
import { installmentPath } from '../lib/casePlaces.ts'
import { installmentLabel } from '../lib/installments.ts'

function uninvoicedMonths(today: string): PeriodChoice[] {
  return [{ value: '', label: '全部月份' }, ...monthChoices(today, today.slice(0, 7))]
}

function UninvoicedRow({ payment, onFilled }: { payment: UninvoicedPayment; onFilled: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const receiptNo = useReceiptNoInput('', () => setError(''))

  async function save(invoiceNotNeeded: boolean): Promise<boolean> {
    setBusy(true)
    try {
      await paymentsApi.updatePaymentRecord(payment.paymentId, {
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
      <Link className="group__link" to={installmentPath(payment.caseId, payment.milestoneId)}>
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

type Props = { open: boolean; onOpenChange: (open: boolean) => void }

function UninvoicedPayments({ open, onOpenChange }: Props) {
  const [month, setMonth] = useState('')
  const [payments, setPayments] = useState<UninvoicedPayment[] | null>(null)
  const section = useRef<HTMLElement>(null)
  const showMonth = useGuardedClose(section, setMonth)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    reportsApi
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

  function filled(payment: UninvoicedPayment) {
    if (isWideScreen()) {
      invoiceInputs()[(payments ?? []).findIndex(({ paymentId }) => paymentId === payment.paymentId) + 1]?.focus()
    }
    setPayments((list) => list && list.filter((p) => p.paymentId !== payment.paymentId))
  }

  function invoiceInputs(): HTMLInputElement[] {
    return [...(section.current?.querySelectorAll<HTMLInputElement>('.uninvoiced-fill .input') ?? [])]
  }

  function moveByKey(event: KeyboardEvent<HTMLElement>) {
    const action = isWideScreen() ? gridAction(event.nativeEvent) : null
    const inputs = invoiceInputs()
    const at = inputs.findIndex((input) => input === event.target)
    if (at >= 0 && (action === 'up' || action === 'down')) {
      event.preventDefault()
      inputs[at + (action === 'up' ? -1 : 1)]?.focus()
    }
  }

  const ready = (payments ?? []).filter(({ invoiceInfo }) => invoiceInfo).length
  if (!open && !month && !error && !payments?.length) {
    return null
  }
  return (
    <section ref={section} id="uninvoiced" className="stack" aria-label="還沒開發票" onKeyDown={moveByKey}>
      <MoneyFold
        title={month ? `${month.replace('-', '/')} 還沒開發票` : '還沒開發票'}
        count={payments?.length ?? 0}
        total={(payments ?? []).reduce((sum, { amount }) => sum + amount, 0)}
        open={open}
        onOpenChange={onOpenChange}
        hint={ready > 0 ? `${ready} 筆已有業主發票資訊` : undefined}
      >
      <PeriodStepper label="收款月份" unit="個月" value={month} newestFirst={uninvoicedMonths(todayInTaipei())} onChange={showMonth} />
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
