import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'
import { api, errorMessage, ledgerExportUrl } from '../api/client.ts'
import type { BillingReadyMilestone, Case, CrewContact, DepositDue, OpenOverpayments, Payable, Receivable, ReceivablesOverview, StopNotice, Studio } from '../api/types.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'
import AppNav from '../components/AppNav.tsx'
import CaseMargins from '../components/CaseMargins.tsx'
import CombinedPaymentRequest from '../components/CombinedPaymentRequest.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import MoneyFold from '../components/MoneyFold.tsx'
import MoreRows from '../components/MoreRows.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PayablesList from '../components/PayablesList.tsx'
import PaymentNotice from '../components/PaymentNotice.tsx'
import RecentPayouts from '../components/RecentPayouts.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import StudioGateNotice from '../components/StudioGateNotice.tsx'
import UninvoicedPayments, { type UninvoicedCount } from '../components/UninvoicedPayments.tsx'
import { paidBatchOf, type PaidBatch } from '../lib/expenses.ts'
import { billingDuePath } from '../lib/billingTrigger.ts'
import { billingByCase, overdueDaysText, outstandingDaysText, overdueNudgeMessage, overduePayments, paymentMethodLabel, remindedText } from '../lib/payments.ts'
import { formatDayRange } from '../lib/schedule.ts'
import { noticeStatus, preBreakBillingTotal, preBreakReadyText, upcomingBillingNotices } from '../lib/stopNotices.ts'
import { useLoaded, type Loaded } from '../lib/useLoaded.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import { formatDate, formatMoney, todayInTaipei } from '../lib/format.ts'
import { foldRows } from '../lib/foldRows.ts'
import { rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { defaultYearEndYear, showYearEndEntry } from '../lib/yearEndCheck.ts'
import { clientRefundsPath } from '../lib/settlement.ts'
import { overpaymentsAnchor } from '../lib/todayTasks.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { useWhenRecorded } from '../lib/recorded.ts'

const moneyTools = [
  { to: '/money/reconcile', title: '對帳', hint: '貼上網銀或信用卡明細' },
  { to: '/money/cash-flow', title: '未來 60 天現金流', hint: '每週預計收付' },
  { to: '/crews', title: '師傅通訊錄', hint: '付款紀錄、對帳單' },
]

function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))} 月`
}

function LedgerExport({ currentMonth, issuesInvoices }: { currentMonth: string; issuesInvoices: boolean }) {
  const [month, setMonth] = useState(currentMonth)
  const valid = /^\d{4}-\d{2}$/.test(month)

  return (
    <section className="stack" aria-label="匯出給會計">
      {showYearEndEntry(todayInTaipei()) && (
        <Link className="button" to={`/money/year-end?year=${defaultYearEndYear(todayInTaipei())}`}>
          年底結帳檢查（{defaultYearEndYear(todayInTaipei())}）
        </Link>
      )}
      <MoneyFold title="匯出給會計">
        <div className="grid-2">
          <label className="field">
            <span>月份</span>
            <input className="input" type="month" value={month} max={currentMonth} onChange={(e) => setMonth(e.target.value)} />
          </label>
          <a
            className={`button button--secondary ledger-export${valid ? '' : ' is-disabled'}`}
            href={valid ? ledgerExportUrl(month) : undefined}
            aria-disabled={!valid}
            download
          >
            下載收支 CSV
          </a>
        </div>
        <Link className={`button button--secondary${valid ? '' : ' is-disabled'}`} to={valid ? `/money/report?month=${month}` : '/money/report'}>
          看月報（可列印／存 PDF）
        </Link>
        <Link className="button button--secondary" to="/money/year">
          年度收支總表（報稅、對帳）
        </Link>
        <Link className="button button--secondary" to="/money/payees">
          付款對象年度彙總（扣繳憑單）
        </Link>
        {issuesInvoices && (
          <Link className="button button--secondary" to="/money/tax">
            營業稅期別（報 401 參考）
          </Link>
        )}
        <p className="hint">CSV 含還沒付的支出。</p>
      </MoneyFold>
    </section>
  )
}

function QuickExpense({ cases }: { cases: Case[] }) {
  const [caseId, setCaseId] = useState(String(cases[0].id))
  const navigate = useNavigate()

  return (
    <section className="stack" aria-label="記一筆支出">
      <h2 className="section-title">記一筆支出</h2>
      <div className="grid-2">
        <label className="field">
          <span>案件</span>
          <select className="input" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="button button--secondary field-action" onClick={() => navigate(`/cases/${caseId}?tab=expenses&add=expense`)}>
          ＋ 記支出
        </button>
      </div>
    </section>
  )
}

function Figures({ overview }: { overview: ReceivablesOverview }) {
  return (
    <section className="figures" aria-label="收款總覽">
      <div className="figure">
        <span className="figure__label">{monthLabel(overview.month)}已收</span>
        <Money className="figure__value" amount={overview.collectedThisMonth} />
        <span className="muted">上個月 <Money amount={overview.collectedLastMonth} /></span>
        {overview.collections.some((c) => c.refundId) && <span className="muted">已扣退給業主的款項</span>}
      </div>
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
        <span className="figure__label">{monthLabel(overview.month)}支出</span>
        <Money className="figure__value" amount={overview.spentThisMonth} />
        <span className="muted">上個月 <Money amount={overview.spentLastMonth} /></span>
      </div>
      <div className="figure">
        <span className="figure__label">{monthLabel(overview.month)}收到減付出</span>
        <Money className="figure__value" amount={overview.collectedThisMonth - overview.spentThisMonth} />
        <span className="muted">不是賺的錢，毛利看下面</span>
      </div>
      <div className="figure figure--wide">
        <span className="figure__label">應付還沒付</span>
        <Money className="figure__value" amount={overview.payables.reduce((sum, p) => sum + p.amount, 0)} />
        <span className="muted">{overview.payables.length > 0 ? `${overview.payables.length} 筆工班或材料款` : '沒有未付的款項'}</span>
      </div>
      <div className="figure figure--wide">
        <span className="figure__label">合約還沒請款</span>
        <Money className="figure__value" amount={overview.unbilled} />
        <span className="muted">進行中案件還沒請款的合約金額</span>
      </div>
    </section>
  )
}

function readyCondition(ready: BillingReadyMilestone): string {
  if (ready.triggerKind === 'trade_start') {
    return `「${ready.trade ?? ''}」已進場`
  }
  if (ready.triggerKind === 'quote_confirmed') {
    return '業主已確認報價'
  }
  if (ready.triggerKind === 'agreement_signed') {
    return '業主已簽設計委託單'
  }
  return ready.triggerKind === 'trade_done' ? `「${ready.trade ?? ''}」全部完工` : '業主已驗收'
}

function BillingReadySection({ ready, onChanged }: { ready: BillingReadyMilestone[]; onChanged: () => void }) {
  const [requestedIds, setRequestedIds] = useState<number[]>([])
  const [openCases, setOpenCases] = useState<number[]>([])
  const gate = useStudioGate('payment')
  const total = ready.reduce((sum, r) => sum + r.amount, 0)
  const groups = billingByCase(ready)
  const [allShown, setAllShown] = useState(false)
  const { first: firstGroups, hidden } = foldRows(groups, 3)
  return (
    <section className="stack" aria-label="可以請款">
      <h2 className="section-title">
        可以請款 <span className="muted">請款條件已達成，共 {formatMoney(total)}</span>
      </h2>
      {(allShown ? groups : firstGroups).map((group) => {
        const first = group.items[0]
        const pending = group.items.filter((r) => !requestedIds.includes(r.milestoneId))
        return (
          <div key={group.caseId} className="stack">
            <ul className="group">
              {group.items.map((r) => (
                <li key={r.milestoneId}>
                  <Link className="group__link" to={billingDuePath(r.caseId)}>
                    <span className="group__main">
                      <span className="group__title">
                        {r.caseName}・{r.name}
                      </span>
                      <span className="muted">
                        {requestedIds.includes(r.milestoneId) ? '已請款' : `${formatDate(r.metOn)} ${readyCondition(r)}，到帳務請款`}
                      </span>
                    </span>
                    <Money amount={r.amount} />
                    <span className="chevron" aria-hidden="true">
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {(pending.length >= 2 || openCases.includes(group.caseId)) && (
              <CombinedPaymentRequest
                caseName={first.caseName}
                clientName={first.clientName}
                items={pending.map((r) => ({ milestoneId: r.milestoneId, name: r.name, amount: r.amount }))}
                gate={gate}
                onRequested={(milestones) => {
                  setRequestedIds((current) => [...current, ...milestones.map((m) => m.id)])
                  setOpenCases((current) => [...current, group.caseId])
                }}
                onDone={() => {
                  setOpenCases((current) => current.filter((caseId) => caseId !== group.caseId))
                  onChanged()
                }}
              />
            )}
          </div>
        )
      })}
      {hidden > 0 && (
        <ul className="group">
          <MoreRows hidden={hidden} open={allShown} onToggle={() => setAllShown(!allShown)} />
        </ul>
      )}
      <StudioGateNotice gate={gate} />
    </section>
  )
}

function PreBreakBillingCard({ notice, today }: { notice: StopNotice; today: string }) {
  const caseName = (caseId: number) => notice.cases.find((c) => c.caseId === caseId)?.name ?? ''
  const readyNow = notice.billing.filter((b) => b.readyNow)
  return (
    <section className="card stack" aria-label="停工前可以請的款">
      <h2 className="section-title">
        停工前可以請的款{' '}
        <span className="muted">
          {notice.title} {formatDayRange(notice.startsOn, notice.endsOn)}，{noticeStatus(notice, today).text}
        </span>
      </h2>
      {notice.billing.length === 0 ? (
        <p className="hint">套用的案件停工前沒有可以請的款。</p>
      ) : (
        <>
          <ul className="group">
            {notice.billing.map((b) => (
              <li key={b.milestoneId} className="group__item row">
                <span className="group__main">
                  <span className="group__title">
                    {caseName(b.caseId)}・第 {b.ordinal} 期 {b.name}
                  </span>
                  <span className="muted">{preBreakReadyText(b)}</span>
                </span>
                <Money amount={b.amount} />
              </li>
            ))}
          </ul>
          <p className="row">
            <strong>停工前可請合計</strong>
            <Money amount={preBreakBillingTotal(notice.billing)} />
          </p>
          {readyNow.length > 0 && <p className="muted">其中現在就可以請 {formatMoney(preBreakBillingTotal(readyNow))}</p>}
        </>
      )}
      <Link className="button button--secondary" to="/studio/stop-notices">
        到停工公告請款與通知
      </Link>
    </section>
  )
}

function OverdueSection({ overdue, studio, onReminded }: { overdue: Receivable[]; studio: Loaded<Studio>; onReminded: (id: number) => void }) {
  const total = overdue.reduce((sum, r) => sum + r.amount, 0)
  return (
    <section className="stack" aria-label="逾期未付">
      <h2 className="section-title">
        逾期未付 <span className="muted">共 {formatMoney(total)}，逾期越久越上面</span>
      </h2>
      <ul className="group">
        {overdue.map((r) => (
          <li key={r.milestoneId}>
            <Link className="group__link" to={`/cases/${r.caseId}?tab=payments`}>
              <span className="group__main">
                <span className="group__title">
                  {r.caseName}・{r.name}
                </span>
                <span className="text-danger">{overdueDaysText(r)}</span>
                {(r.paidAmount ?? 0) > 0 && (
                  <span className="text-warning">
                    已收 {formatMoney(r.paidAmount ?? 0)}，尚差 {formatMoney(r.amount)}
                  </span>
                )}
                {!r.transferReported && <span className="muted">{remindedText(r)}</span>}
              </span>
              <Money amount={r.amount} />
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
            <div className="overdue-nudge">
              {r.transferReported ? (
                <span className="badge badge--warning">業主已回報匯款，待確認</span>
              ) : (
                <LineShareLink className="button button--line button--small" message={overdueNudgeMessage(r, studio.value)} needs={[studio]} onShared={() => onReminded(r.milestoneId)}>
                  {(r.remindCount ?? 0) > 0 ? '再傳催款訊息' : '傳催款訊息'}
                </LineShareLink>
              )}
            </div>
          </li>
        ))}
      </ul>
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

function UninvoicedJump({ count, onJump }: { count: UninvoicedCount; onJump: () => void }) {
  return (
    <div className="notice notice--warning notice--action" role="status">
      <span>
        {count.total} 筆收款還沒開發票{count.ready > 0 && `，其中 ${count.ready} 筆已有業主發票資訊`}
      </span>
      <button type="button" className="button button--quiet button--small" onClick={onJump}>
        去填號碼
      </button>
    </div>
  )
}

function ReceivablesPage() {
  const [overview, setOverview] = useState<ReceivablesOverview | null>(null)
  const [cases, setCases] = useState<Case[]>([])
  const [error, setError] = useState('')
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
  const [uninvoicedCount, setUninvoicedCount] = useState<UninvoicedCount>({ total: 0, ready: 0 })
  const uninvoicedFilled = useCallback(
    (hadInvoiceInfo: boolean) =>
      setUninvoicedCount((count) => ({ total: Math.max(0, count.total - 1), ready: Math.max(0, count.ready - (hadInvoiceInfo ? 1 : 0)) })),
    [],
  )

  useEffect(() => {
    api
      .listCases(false)
      .then(setCases)
      .catch(() => setCases([]))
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
  const overdue = overduePayments(overview?.receivables ?? [])
  const notOverdue = (overview?.receivables ?? []).filter((r) => !overdue.includes(r))

  function jumpToUninvoiced() {
    flushSync(() => setUninvoicedOpen(true))
    document.getElementById('uninvoiced')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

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

  return (
    <main className="page page--with-bar">
      <PageHeader title="收支" />
      <ErrorText message={error} />
      {overview && (
        <>
          {studio?.issuesInvoices && uninvoicedCount.total > 0 && <UninvoicedJump count={uninvoicedCount} onJump={jumpToUninvoiced} />}
          <Figures overview={overview} />
          {overview.margins.length > 0 && <CaseMargins margins={overview.margins} />}
          {overdue.length > 0 && (
            <OverdueSection overdue={overdue} studio={studioInfo} onReminded={recordReminder} />
          )}
          <ul className="group" aria-label="對帳與付款工具">
            {moneyTools.map(({ to, title, hint }) => (
              <li key={to}>
                <Link className="group__link" to={to}>
                  <span className="group__main">
                    <span className="group__title">{title}</span>
                    <span className="muted">{hint}</span>
                  </span>
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {cases.length > 0 && <QuickExpense cases={cases} />}
          {upcomingBillingNotices(stopNotices, today).map((notice) => (
            <PreBreakBillingCard key={notice.id} notice={notice} today={today} />
          ))}
          {(overview.billingReady ?? []).length > 0 && <BillingReadySection ready={overview.billingReady ?? []} onChanged={load} />}
          {overview.retentionDue.length > 0 && (
            <section className="stack" aria-label="保留款可以請款了">
              <h2 className="section-title">
                保留款可以請款了 <span className="muted">驗收後約定的月數已到</span>
              </h2>
              <ul className="group">
                {overview.retentionDue.map((r) => (
                  <li key={r.milestoneId}>
                    <Link className="group__link" to={`/cases/${r.caseId}?tab=payments`}>
                      <span className="group__main">
                        <span className="group__title">
                          {r.caseName}・{r.name}
                        </span>
                        <span className="muted">
                          驗收後 {r.retentionMonths} 個月，{formatDate(r.dueOn)} 起可請款
                        </span>
                      </span>
                      <Money amount={r.amount} />
                      <span className="chevron" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {overpayments && overpayments.items.length > 0 && <OverpaymentsSection open={overpayments} />}
          {(overview.deposits ?? []).length > 0 && <DepositsDueSection total={overview.depositsOutstanding ?? 0} deposits={overview.deposits ?? []} />}
          {(overview.unbilledAdvances ?? []).length > 0 && (
            <section className="stack" aria-label="代墊款還沒請">
              <h2 className="section-title">
                代墊款還沒請
              </h2>
              <ul className="group">
                {(overview.unbilledAdvances ?? []).map((a) => (
                  <li key={a.caseId}>
                    <Link className="group__link" to={`/cases/${a.caseId}?tab=payments`}>
                      <span className="group__main">
                        <span className="group__title">{a.caseName}</span>
                        <span className="muted">{a.count} 筆代墊未請款</span>
                      </span>
                      <Money amount={a.amount} />
                      <span className="chevron" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(notOverdue.length > 0 || overdue.length === 0) && (
            <section className="stack" aria-label="待收款">
              <h2 className="section-title">
                待收款 <span className="muted">{overdue.length > 0 ? '逾期的在上面，這裡不重複列' : '請款越久越上面'}</span>
              </h2>
              {notOverdue.length === 0 ? (
                <p className="empty">目前沒有已請款未收的款項。</p>
              ) : (
                <ul className="group">
                  {notOverdue.map((r) => (
                    <li key={r.milestoneId}>
                      <Link className="group__link" to={`/cases/${r.caseId}?tab=payments`}>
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
              )}
            </section>
          )}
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
          {overview.payables.length > 0 && <PayablesList payables={overview.payables} contacts={contacts} today={today} openDue={hash === '#payables'} onPaid={markPaid} />}
          {overview.recentlyPaid.length > 0 && (
            <section className="stack" aria-label="最近已付">
              <MoneyFold title="最近已付" count={overview.recentlyPaid.length} total={overview.recentlyPaid.reduce((sum, { amount }) => sum + amount, 0)} hint="30 天內付的，可傳付款通知。">
                <RecentPayouts paid={overview.recentlyPaid} />
              </MoneyFold>
            </section>
          )}
          {studio?.issuesInvoices && <UninvoicedPayments onAllCount={setUninvoicedCount} onFilled={uninvoicedFilled} open={uninvoicedOpen} onOpenChange={setUninvoicedOpen} />}
          <section className="stack" aria-label="本月已收">
            <MoneyFold title={`${monthLabel(overview.month)}已收`} count={overview.collections.length} total={overview.collectedThisMonth}>
              {(overview.collectedByMethod ?? []).length > 0 && (
                <ul className="method-totals" aria-label="依付款方式">
                  {(overview.collectedByMethod ?? []).map((total) => (
                    <li key={total.method || 'unrecorded'} className="method-totals__item">
                      <span className="muted">
                        {paymentMethodLabel(total.method)} {total.count} 筆
                      </span>
                      <Money amount={total.amount} />
                    </li>
                  ))}
                </ul>
              )}
              {overview.collections.length === 0 ? (
                <p className="empty">這個月還沒有記錄收款。</p>
              ) : (
                <ul className="group">
                  {overview.collections.map((c) => (
                    <li key={c.refundId ? `refund-${c.refundId}` : c.milestoneId}>
                      <Link className="group__link" to={c.refundId ? `/cases/${c.caseId}/settlement` : `/cases/${c.caseId}?tab=payments`}>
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
          <LedgerExport currentMonth={overview.month} issuesInvoices={studio?.issuesInvoices ?? false} />
        </>
      )}
      <AppNav />
    </main>
  )
}

export default ReceivablesPage
