import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api } from '../api/client.ts'
import type { Collection, CrewContact, DepositDue, MethodTotal, OpenOverpayments, Payable, PaymentMilestone, Receivable, ReceivablesOverview, StopNotice, UnbilledCase } from '../api/types.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'
import AppNav from '../components/AppNav.tsx'
import CaseMargins from '../components/CaseMargins.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import MoneyFold from '../components/MoneyFold.tsx'
import MoneySwitch from '../components/money/MoneySwitch.tsx'
import MoneyToCollect from '../components/money/MoneyToCollect.tsx'
import MoneyTools from '../components/money/MoneyTools.tsx'
import MonthResult from '../components/money/MonthResult.tsx'
import RecordedNotice, { type Recorded } from '../components/money/RecordedNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PayablesList from '../components/PayablesList.tsx'
import PendingClaims from '../components/payouts/PendingClaims.tsx'
import PaymentNotice from '../components/PaymentNotice.tsx'
import RecentPayouts from '../components/RecentPayouts.tsx'
import UninvoicedPayments from '../components/UninvoicedPayments.tsx'
import { paidBatchOf, type PaidBatch } from '../lib/expenses.ts'
import { monthName } from '../lib/dateText.ts'
import { afterPayment, owedGroups, sumOf, unaskedRows } from '../lib/moneyDue.ts'
import { rememberedMoneyView, viewOfAnchor } from '../lib/moneyView.ts'
import { newestPayment, paymentMethodLabel } from '../lib/payments.ts'
import { upcomingBillingNotices } from '../lib/stopNotices.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { overpaymentsAnchor } from '../lib/todayTasks.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
import '../styles/money-page.css'
import '../styles/money-desk.css'
import '../styles/money-owed.css'
import { casePageApi } from '../api/casePage.ts'
import { reportsApi } from '../api/reports.ts'
import { paymentsApi } from '../api/payments.ts'
import { expensesApi } from '../api/expenses.ts'
import { errorMessage } from '../api/request.ts'
import { installmentPath, clientRefundsPath } from '../lib/casePlaces.ts'

function UnbilledCases({ total, cases }: { total: number; cases: UnbilledCase[] }) {
  return (
    <section className="stack" aria-label="合約還沒請款" id="unbilled">
      <MoneyFold title="合約還沒請款" count={cases.length} unit="案" total={total}>
        <ul className="group">
          {cases.map((c) => (
            <li key={c.caseId}>
              <Link className="group__link" to={`/cases/${c.caseId}?tab=payments`}>
                <span className="group__main">
                  <span className="group__title">{c.caseName}</span>
                </span>
                <Money amount={c.amount} />
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </MoneyFold>
    </section>
  )
}

function DepositsDueSection({ total, deposits }: { total: number; deposits: DepositDue[] }) {
  const [open, setOpen] = useState(() => deposits.some((d) => d.overdue))
  return (
    <section className="stack" aria-label="押金待退" id="deposits">
      <MoneyFold title="押金待退" count={deposits.length} total={total} open={open} onOpenChange={setOpen}>
        <ul className="group">
          {deposits.map((d) => (
            <li key={d.depositId}>
              <Link className="group__link" to={`/cases/${d.caseId}?tab=deposits`}>
                <span className="group__main">
                  <span className="group__title">
                    {d.caseName}・{d.payee}
                    {d.overdue && (
                      <>
                        {' '}
                        <span className="badge badge--overdue">到期未退</span>
                      </>
                    )}
                  </span>
                  <span className="muted">
                    {formatPlanDay(d.paidOn)} 付{d.expectedRefundOn ? `，預計 ${formatPlanDay(d.expectedRefundOn)} 退` : '，未填預計退還日'}
                  </span>
                </span>
                <Money amount={d.amount} />
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </MoneyFold>
    </section>
  )
}

function OverpaymentsSection({ open }: { open: OpenOverpayments }) {
  return (
    <section className="stack" aria-label="溢收待退" id={overpaymentsAnchor}>
      <h2 className="section-title">
        溢收待退 <Money amount={open.total} /> <span className="muted">退了記在結算單</span>
      </h2>
      <ul className="group">
        {open.items.map((o) => (
          <li key={o.caseId}>
            <Link className="group__link" to={clientRefundsPath(o.caseId)}>
              <span className="group__main">
                <span className="group__title">{o.caseName}</span>
                <span className="muted">{o.archived ? '已封存・到結算單記錄退款' : '到結算單記錄退款'}</span>
              </span>
              <Money amount={o.amount} />
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

type CollectedProps = { month: string; total: number; collections: Collection[]; byMethod: MethodTotal[] }

function CollectedThisMonth({ month, total, collections, byMethod }: CollectedProps) {
  return (
    <section className="stack" aria-label="本月已收" id="collected">
      <MoneyFold title={`${monthName(month)}已收`} count={collections.length} total={total}>
        {byMethod.length > 0 && (
          <ul className="method-totals" aria-label="依付款方式">
            {byMethod.map((method) => (
              <li key={method.method || 'unrecorded'} className="method-totals__item">
                <span className="muted">
                  {paymentMethodLabel(method.method)} {method.count} 筆
                </span>
                <Money amount={method.amount} />
              </li>
            ))}
          </ul>
        )}
        {collections.length === 0 ? (
          <p className="empty">這個月還沒有記錄收款。</p>
        ) : (
          <ul className="group">
            {collections.map((c) => (
              <li key={c.refundId ? `refund-${c.refundId}` : `payment-${c.paymentId}`}>
                <Link className="group__link" to={c.refundId ? `/cases/${c.caseId}/settlement` : installmentPath(c.caseId, c.milestoneId)}>
                  <span className="group__main">
                    <span className="group__title">
                      {c.caseName}・{c.name}
                    </span>
                    <span className="muted">
                      {c.refundId ? `${formatDate(c.paidAt)} 退給業主` : `${formatDate(c.paidAt)} 收款${c.kind === 'advance' ? '（代墊款）' : ''}`}
                    </span>
                  </span>
                  <Money amount={c.paidAmount} />
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </MoneyFold>
    </section>
  )
}

function ReceivablesPage() {
  const [overview, setOverview] = useState<ReceivablesOverview | null>(null)
  const [error, setError] = useState('')
  const [recorded, setRecorded] = useState<Recorded | null>(null)
  const [justPaid, setJustPaid] = useState<PaidBatch | null>(null)
  const [contacts, setContacts] = useState<CrewContact[] | null>(null)
  const studioInfo = useLoaded('studio', async () => {
    const loaded = await api.getStudio()
    rememberIssuesInvoices(loaded.issuesInvoices)
    return loaded
  })
  const studio = studioInfo.value
  const [stopNotices, setStopNotices] = useState<StopNotice[]>([])
  const [overpayments, setOverpayments] = useState<OpenOverpayments | null>(null)

  useEffect(() => {
    api
      .listStopNotices()
      .then((list) => setStopNotices(Array.isArray(list) ? list : []))
      .catch(() => setStopNotices([]))
    casePageApi
      .listCrewContacts()
      .then((list) => setContacts(Array.isArray(list) ? list : null))
      .catch(() => setContacts(null))
    api
      .listOpenOverpayments()
      .then((open) => setOverpayments(Array.isArray(open?.items) ? open : null))
      .catch(() => setOverpayments(null))
  }, [])

  const { load } = useMoneyLoad('receivables', reportsApi.receivables, setOverview, (failure) => setError(errorMessage(failure)))

  const { hash, key: visit } = useLocation()
  const anchor = hash.slice(1)
  const [remembered] = useState(rememberedMoneyView)
  const shown = viewOfAnchor(anchor) ?? remembered
  const [uninvoicedOpen, setUninvoicedOpen] = useState(anchor === 'uninvoiced')
  const loaded = overview !== null
  const overpaymentsShown = loaded && (overpayments?.items.length ?? 0) > 0
  const invoicesShown = loaded && (studio?.issuesInvoices ?? false)
  const arrivedOn = useRef('')
  useEffect(() => {
    const target = loaded && arrivedOn.current !== visit ? document.getElementById(anchor) : null
    if (target) {
      arrivedOn.current = visit
      target.querySelector<HTMLDetailsElement>('details.money-fold')?.setAttribute('open', '')
      target.scrollIntoView?.({ block: 'start' })
    }
  }, [loaded, overpaymentsShown, invoicesShown, anchor, visit])
  const today = todayInTaipei()
  const pendingClaims = overview?.pendingClaims ?? []
  const notices = upcomingBillingNotices(stopNotices, today).filter((notice) => notice.billing.length > 0)

  function showPaid(receivable: Receivable, paid: PaymentMilestone) {
    setRecorded({ receivable, paid })
    setOverview((current) => current && afterPayment(current, paid))
    void load()
  }

  async function recordReminder(ids: number[]) {
    try {
      await Promise.all(ids.map((id) => paymentsApi.recordPaymentReminder(id)))
      setError('')
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function markPaid(items: Payable[], paidOn: string) {
    try {
      await expensesApi.markExpensesPaid({ ids: items.map((item) => item.expenseId), paidOn })
      setError('')
      setJustPaid(paidBatchOf(items, paidOn))
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <main className="page page--with-bar page--wide desk desk--right">
      <PageHeader title="收支" />
      <ErrorText message={error} />
      {overview && (
        <>
          <div className="desk__main money-desk">
            <MoneySwitch shown={shown} overview={overview} today={today} />
            <div className="stack" hidden={shown !== 'collect'}>
              <MoneyToCollect
                groups={owedGroups(overview.receivables)}
                rows={unaskedRows(overview)}
                notices={notices}
                today={today}
                studio={studioInfo}
                onReminded={recordReminder}
                onPaid={showPaid}
                onChanged={load}
              />
              {overpayments && overpayments.items.length > 0 && <OverpaymentsSection open={overpayments} />}
              {studio?.issuesInvoices && <UninvoicedPayments open={uninvoicedOpen} onOpenChange={setUninvoicedOpen} />}
              {(overview.deposits ?? []).length > 0 && <DepositsDueSection total={overview.depositsOutstanding ?? 0} deposits={overview.deposits ?? []} />}
              {(overview.unbilledCases ?? []).length > 0 && <UnbilledCases total={overview.unbilled} cases={overview.unbilledCases ?? []} />}
              <CollectedThisMonth month={overview.month} total={overview.collectedThisMonth} collections={overview.collections} byMethod={overview.collectedByMethod ?? []} />
            </div>
            <div className="stack" hidden={shown !== 'pay'}>
              {justPaid && (
                <section className="stack" aria-label="付款通知">
                  <PaymentNotice
                    batch={justPaid}
                    title={`已標記付給${justPaid.payee}，傳付款通知讓師傅知道`}
                    doneLabel="先不用"
                    onDone={() => setJustPaid(null)}
                  />
                </section>
              )}
              <PendingClaims claims={pendingClaims} />
              {overview.payables.length > 0 ? (
                <PayablesList payables={overview.payables} payoutsLeft={overview.payoutsLeft} contacts={contacts} today={today} arrived={anchor === 'payables'} onPaid={markPaid} />
              ) : (
                pendingClaims.length === 0 && <p className="empty">沒有還沒付師傅的錢。</p>
              )}
              {overview.recentlyPaid.length > 0 && (
                <section className="stack" aria-label="最近已付" id="paid">
                  <MoneyFold title="最近已付" count={overview.recentlyPaid.length} total={sumOf(overview.recentlyPaid)} hint="30 天內付的，可傳付款通知。">
                    <RecentPayouts paid={overview.recentlyPaid} from="/money#paid" />
                  </MoneyFold>
                </section>
              )}
            </div>
          </div>
          <div className="desk__side">
            <MonthResult months={overview.months} refundedThisMonth={overview.collections.some((c) => c.refundId)} />
            {overview.margins.length > 0 && <CaseMargins margins={overview.margins} />}
            <MoneyTools currentMonth={overview.month} issuesInvoices={studio?.issuesInvoices ?? false} />
          </div>
        </>
      )}
      {recorded && <RecordedNotice key={recorded.paid.id + (newestPayment(recorded.paid)?.id ?? 0)} recorded={recorded} onUndone={load} onClose={() => setRecorded(null)} />}
      <AppNav />
    </main>
  )
}

export default ReceivablesPage
