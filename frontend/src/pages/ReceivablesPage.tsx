import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Collection, CrewContact, DepositDue, MethodTotal, OpenOverpayments, Payable, Receivable, ReceivablesOverview, StopNotice } from '../api/types.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'
import AppNav from '../components/AppNav.tsx'
import CaseMargins from '../components/CaseMargins.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import MoneyFold from '../components/MoneyFold.tsx'
import MoneyToCollect from '../components/money/MoneyToCollect.tsx'
import MoneyTools from '../components/money/MoneyTools.tsx'
import MonthResult from '../components/money/MonthResult.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PayablesList from '../components/PayablesList.tsx'
import PaymentNotice from '../components/PaymentNotice.tsx'
import RecentPayouts from '../components/RecentPayouts.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import UninvoicedPayments from '../components/UninvoicedPayments.tsx'
import { duePayables, paidBatchOf, type PaidBatch } from '../lib/expenses.ts'
import { installmentPath } from '../lib/billingTrigger.ts'
import { moneyToCollect } from '../lib/moneyDue.ts'
import { monthName } from '../lib/monthTrend.ts'
import { outstandingDaysText, paymentMethodLabel } from '../lib/payments.ts'
import { upcomingBillingNotices } from '../lib/stopNotices.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { formatDate, formatMoney, todayInTaipei } from '../lib/format.ts'
import { rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { clientRefundsPath } from '../lib/settlement.ts'
import { overpaymentsAnchor } from '../lib/todayTasks.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import { useWhenRecorded } from '../lib/recorded.ts'
import '../styles/money-page.css'
import '../styles/money-desk.css'

function StillToCome({ overview }: { overview: ReceivablesOverview }) {
  return (
    <section className="figures" aria-label="還沒進帳的錢">
      <div className="figure">
        <span className="figure__label">已請款未收</span>
        <Money className="figure__value" amount={overview.outstanding} />
        {overview.overdue > 0 ? (
          <span className="text-danger">
            逾期 <Money amount={overview.overdue} />
          </span>
        ) : (
          <span className="muted">沒有逾期</span>
        )}
      </div>
      <div className="figure">
        <span className="figure__label">合約還沒請款</span>
        <Money className="figure__value" amount={overview.unbilled} />
        <span className="muted">進行中案件</span>
      </div>
    </section>
  )
}

function DepositsDueSection({ total, deposits }: { total: number; deposits: DepositDue[] }) {
  const [open, setOpen] = useState(() => deposits.some((d) => d.overdue))
  return (
    <section className="stack" aria-label="押金待退">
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

function WaitingForClients({ waiting }: { waiting: Receivable[] }) {
  return (
    <section className="stack" aria-label="等業主付款">
      <MoneyFold title="等業主付款" count={waiting.length} total={waiting.reduce((sum, { amount }) => sum + amount, 0)}>
        <ul className="group">
          {waiting.map((r) => (
            <li key={r.milestoneId}>
              <Link className="group__link" to={installmentPath(r.caseId, r.milestoneId)}>
                <span className="group__main">
                  <span className="group__title">
                    {r.caseName}・{r.name}
                  </span>
                  <span className="row">
                    <StatusBadge status={r.status} />
                    {r.kind === 'advance' && <span className="badge">代墊</span>}
                    <span className="muted">
                      {formatDate(r.requestedAt)} 請款{outstandingDaysText(r.daysOutstanding)}
                    </span>
                  </span>
                  {(r.paidAmount ?? 0) > 0 && (
                    <span className="text-warning">
                      已收 {formatMoney(r.paidAmount ?? 0)}，尚差 {formatMoney(r.amount)}
                    </span>
                  )}
                </span>
                <Money amount={r.amount} />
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

type CollectedProps = { month: string; total: number; collections: Collection[]; byMethod: MethodTotal[] }

function CollectedThisMonth({ month, total, collections, byMethod }: CollectedProps) {
  return (
    <section className="stack" aria-label="本月已收">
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
              <li key={c.refundId ? `refund-${c.refundId}` : c.milestoneId}>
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
  const wide = useWideScreen()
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
    api
      .listCrewContacts()
      .then((list) => setContacts(Array.isArray(list) ? list : null))
      .catch(() => setContacts(null))
    api
      .listOpenOverpayments()
      .then((open) => setOverpayments(Array.isArray(open?.items) ? open : null))
      .catch(() => setOverpayments(null))
  }, [])

  const { load } = useFreshLoad('receivables', api.receivables, setOverview, (failure) => setError(errorMessage(failure)))
  useWhenRecorded(null, load)

  const { hash } = useLocation()
  const [uninvoicedOpen, setUninvoicedOpen] = useState(hash === '#uninvoiced')
  const loaded = overview !== null
  useEffect(() => {
    if (loaded && hash === '#payables') {
      document.getElementById('payables')?.scrollIntoView?.({ block: 'start' })
    }
  }, [loaded, hash])
  const overpaymentsShown = loaded && (overpayments?.items.length ?? 0) > 0
  useEffect(() => {
    if (overpaymentsShown && hash === `#${overpaymentsAnchor}`) {
      document.getElementById(overpaymentsAnchor)?.scrollIntoView?.({ block: 'start' })
    }
  }, [overpaymentsShown, hash])
  const invoicesShown = loaded && (studio?.issuesInvoices ?? false)
  useEffect(() => {
    if (invoicesShown && hash === '#uninvoiced') {
      document.getElementById('uninvoiced')?.scrollIntoView?.({ block: 'start' })
    }
  }, [invoicesShown, hash])
  const today = todayInTaipei()
  const { rows, waiting } = overview ? moneyToCollect(overview) : { rows: [], waiting: [] }
  const notices = upcomingBillingNotices(stopNotices, today).filter((notice) => notice.billing.length > 0)
  const nothingDue = !overpaymentsShown && rows.length === 0 && notices.length === 0 && duePayables(overview?.payables ?? [], today).length === 0

  async function recordReminder(id: number) {
    try {
      await api.recordPaymentReminder(id)
      setError('')
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function markPaid(items: Payable[], paidOn: string) {
    try {
      await api.markExpensesPaid({ ids: items.map((item) => item.expenseId), paidOn })
      setError('')
      setJustPaid(paidBatchOf(items, paidOn))
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const alreadyMoved = overview && (
    <>
      <CollectedThisMonth month={overview.month} total={overview.collectedThisMonth} collections={overview.collections} byMethod={overview.collectedByMethod ?? []} />
      {overview.recentlyPaid.length > 0 && (
        <section className="stack" aria-label="最近已付">
          <MoneyFold title="最近已付" count={overview.recentlyPaid.length} total={overview.recentlyPaid.reduce((sum, { amount }) => sum + amount, 0)} hint="30 天內付的，可傳付款通知。">
            <RecentPayouts paid={overview.recentlyPaid} />
          </MoneyFold>
        </section>
      )}
    </>
  )

  return (
    <main className="page page--with-bar page--wide desk desk--right">
      <PageHeader title="收支" />
      <ErrorText message={error} />
      {overview && (
        <>
          <div className="desk__main money-desk">
            {nothingDue && <p className="empty">今天沒有要收、要付的錢。</p>}
            {(rows.length > 0 || notices.length > 0) && <MoneyToCollect rows={rows} notices={notices} today={today} studio={studioInfo} onReminded={recordReminder} onChanged={load} />}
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
            {overview.payables.length > 0 && <PayablesList payables={overview.payables} contacts={contacts} today={today} arrived={hash === '#payables'} onPaid={markPaid} />}
            {overpayments && overpayments.items.length > 0 && <OverpaymentsSection open={overpayments} />}
            {studio?.issuesInvoices && <UninvoicedPayments open={uninvoicedOpen} onOpenChange={setUninvoicedOpen} />}
            {(overview.deposits ?? []).length > 0 && <DepositsDueSection total={overview.depositsOutstanding ?? 0} deposits={overview.deposits ?? []} />}
            {waiting.length > 0 && <WaitingForClients waiting={waiting} />}
            {wide && alreadyMoved}
          </div>
          <div className="desk__side">
            <MonthResult months={overview.months} refundedThisMonth={overview.collections.some((c) => c.refundId)} />
            <StillToCome overview={overview} />
            {overview.margins.length > 0 && <CaseMargins margins={overview.margins} />}
            {!wide && alreadyMoved}
            <MoneyTools currentMonth={overview.month} issuesInvoices={studio?.issuesInvoices ?? false} />
          </div>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default ReceivablesPage
