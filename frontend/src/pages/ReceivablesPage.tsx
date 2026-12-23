import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'
import { api, errorMessage, ledgerExportUrl } from '../api/client.ts'
import type { BillingReadyMilestone, Case, CaseMargin, CrewContact, DepositDue, OpenOverpayments, Payable, Receivable, ReceivablesOverview, StopNotice, Studio } from '../api/types.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'
import AppNav from '../components/AppNav.tsx'
import CombinedPaymentRequest from '../components/CombinedPaymentRequest.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import MoneyFold from '../components/MoneyFold.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PayeeContactLink from '../components/PayeeContactLink.tsx'
import PaidOnField from '../components/PaidOnField.tsx'
import PaymentNotice from '../components/PaymentNotice.tsx'
import RecentPayouts from '../components/RecentPayouts.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import StudioGateNotice from '../components/StudioGateNotice.tsx'
import UninvoicedPayments, { type UninvoicedCount } from '../components/UninvoicedPayments.tsx'
import { caseMarginPath, duePayables, duePayableText, grossMargin, missingEstimateLabel, payableMessage, payablesByPayee, paidBatchOf, validPaidOn, withPercent, type PaidBatch, type PayeeDues } from '../lib/expenses.ts'
import { expectedMargin, tradeName } from '../lib/caseProfit.ts'
import { lineShareUrl } from '../lib/share.ts'
import { billingDuePath } from '../lib/billingTrigger.ts'
import { billingByCase, overdueDaysText, outstandingDaysText, overdueNudgeMessage, overduePayments, paymentMethodLabel, remindedText } from '../lib/payments.ts'
import { formatDayRange } from '../lib/schedule.ts'
import { noticeStatus, preBreakBillingTotal, preBreakReadyText, upcomingBillingNotices } from '../lib/stopNotices.ts'
import { useLoaded, type Loaded } from '../lib/useLoaded.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import { formatDate, formatMoney, todayInTaipei } from '../lib/format.ts'
import { rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { defaultYearEndYear, showYearEndEntry } from '../lib/yearEndCheck.ts'
import { clientRefundsPath } from '../lib/settlement.ts'
import { overpaymentsAnchor } from '../lib/todayTasks.ts'

function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))} 月`
}

function LedgerExport({ currentMonth, issuesInvoices }: { currentMonth: string; issuesInvoices: boolean }) {
  const [month, setMonth] = useState(currentMonth)
  const valid = /^\d{4}-\d{2}$/.test(month)

  return (
    <section className="stack" aria-label="匯出給會計">
      <h2 className="section-title">匯出給會計</h2>
      {showYearEndEntry(todayInTaipei()) && (
        <Link className="button" to={`/money/year-end?year=${defaultYearEndYear(todayInTaipei())}`}>
          年底結帳檢查（{defaultYearEndYear(todayInTaipei())}）
        </Link>
      )}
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
        <span className="figure__label">{monthLabel(overview.month)}淨收</span>
        <Money className="figure__value" amount={overview.collectedThisMonth - overview.spentThisMonth} />
        <span className="muted">已收扣掉支出</span>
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

function PayeeActions({ dues, onPaid }: { dues: PayeeDues; onPaid: (paidOn: string) => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [paidOn, setPaidOn] = useState(todayInTaipei)

  if (confirming) {
    return (
      <div className="stack">
        <p>
          確定已付給{dues.payee}共 <Money amount={dues.total} />（{dues.items.length} 筆）？
        </p>
        <PaidOnField value={paidOn} onChange={setPaidOn} />
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setConfirming(false)}>
            取消
          </button>
          <button
            type="button"
            className="button button--primary"
            disabled={busy || !validPaidOn(paidOn)}
            onClick={async () => {
              setBusy(true)
              await onPaid(paidOn)
              setBusy(false)
              setConfirming(false)
            }}
          >
            確定已付
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="button-row">
      <a className="button button--line button--small" href={lineShareUrl(payableMessage(dues))} target="_blank" rel="noreferrer">
        傳對帳明細給{dues.payee}
      </a>
      <button
        type="button"
        className="button button--secondary button--small"
        onClick={() => {
          setPaidOn(todayInTaipei())
          setConfirming(true)
        }}
      >
        全部標記已付
      </button>
    </div>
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
  return (
    <section className="stack" aria-label="可以請款">
      <h2 className="section-title">
        可以請款 <span className="muted">請款條件已達成，共 {formatMoney(total)}</span>
      </h2>
      {groups.map((group) => {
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
  return (
    <section className="stack" aria-label="押金待退">
      <h2 className="section-title">
        押金待退 <Money amount={total} />
      </h2>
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

function DuePayableRow({ payable, today, onPaid }: { payable: Payable; today: string; onPaid: (paidOn: string) => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [paidOn, setPaidOn] = useState(today)
  return (
    <li>
      <Link className="group__link" to={`/cases/${payable.caseId}?tab=expenses`}>
        <span className="group__main">
          <span className="group__title">{[payable.payee, payable.caseName, payable.trade].filter(Boolean).join('・')}</span>
          <span className={payable.dueOn === today ? 'text-warning' : 'text-danger'}>{duePayableText(payable, today)}</span>
        </span>
        <Money amount={payable.amount} />
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      {confirming ? (
        <div className="stack due-payable__confirm">
          <p>
            確定已付給{payable.payee} <Money amount={payable.amount} />？
          </p>
          <PaidOnField value={paidOn} onChange={setPaidOn} />
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setConfirming(false)}>
              取消
            </button>
            <button
              type="button"
              className="button button--primary"
              disabled={busy || !validPaidOn(paidOn)}
              onClick={async () => {
                setBusy(true)
                await onPaid(paidOn)
                setBusy(false)
                setConfirming(false)
              }}
            >
              確定已付
            </button>
          </div>
        </div>
      ) : (
        <div className="overdue-nudge">
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => {
              setPaidOn(todayInTaipei())
              setConfirming(true)
            }}
          >
            標記已付
          </button>
        </div>
      )}
    </li>
  )
}

function DuePayablesSection({ due, today, onPaid }: { due: Payable[]; today: string; onPaid: (payable: Payable, paidOn: string) => Promise<void> }) {
  return (
    <section className="stack" aria-label="該付款了">
      <h3 className="section-title">
        該付款了 <span className="muted">已到付款日，共 {formatMoney(due.reduce((sum, p) => sum + p.amount, 0))}</span>
      </h3>
      <ul className="group">
        {due.map((p) => (
          <DuePayableRow key={p.expenseId} payable={p} today={today} onPaid={(paidOn) => onPaid(p, paidOn)} />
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

  const load = useCallback(() => {
    api
      .receivables()
      .then(setOverview)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  useEffect(load, [load])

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
  const due = duePayables(overview?.payables ?? [], today)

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
          {overduePayments(overview.receivables).length > 0 && (
            <OverdueSection overdue={overduePayments(overview.receivables)} studio={studioInfo} onReminded={recordReminder} />
          )}
          <ul className="group" aria-label="對帳">
            <li>
              <Link className="group__link" to="/money/reconcile">
                <span className="group__main">
                  <span className="group__title">對帳</span>
                  <span className="muted">貼上網銀或信用卡明細</span>
                </span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          </ul>
          <ul className="group" aria-label="現金流預估">
            <li>
              <Link className="group__link" to="/money/cash-flow">
                <span className="group__main">
                  <span className="group__title">未來 60 天現金流</span>
                  <span className="muted">每週預計收付</span>
                </span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          </ul>
          <ul className="group" aria-label="師傅通訊錄">
            <li>
              <Link className="group__link" to="/crews">
                <span className="group__main">
                  <span className="group__title">師傅通訊錄</span>
                  <span className="muted">付款紀錄、對帳單</span>
                </span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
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
          <section className="stack" aria-label="待收款">
            <h2 className="section-title">
              待收款 <span className="muted">請款越久越上面</span>
            </h2>
            {overview.receivables.length === 0 ? (
              <p className="empty">目前沒有已請款未收的款項。</p>
            ) : (
              <ul className="group">
                {overview.receivables.map((r) => (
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
          {overview.payables.length > 0 && (
            <section className="stack" aria-label="應付款" id="payables">
              <h2 className="section-title">
                應付款 <span className="muted">依對象合計，可傳對帳明細</span>
              </h2>
              {due.length > 0 && <DuePayablesSection due={due} today={today} onPaid={(payable, paidOn) => markPaid([payable], paidOn)} />}
              {payablesByPayee(overview.payables).map((dues) => (
                <div key={dues.payee} className="card stack">
                  <div className="row">
                    <PayeeContactLink payee={dues.payee} trades={[...new Set(dues.items.map((item) => item.trade).filter(Boolean))]} contacts={contacts} />
                    <Money amount={dues.total} />
                  </div>
                  <ul className="group">
                    {dues.items.map((p) => (
                      <li key={p.expenseId}>
                        <Link className="group__link" to={`/cases/${p.caseId}?tab=expenses`}>
                          <span className="group__main">
                            <span className="group__title">{[p.caseName, p.trade].filter(Boolean).join('・')}</span>
                            <span className="muted">{formatDate(p.spentOn)}</span>
                          </span>
                          <Money amount={p.amount} />
                          <span className="chevron" aria-hidden="true">
                            ›
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <PayeeActions dues={dues} onPaid={(paidOn) => markPaid(dues.items, paidOn)} />
                </div>
              ))}
            </section>
          )}
          {overview.recentlyPaid.length > 0 && (
            <section className="stack" aria-label="最近已付">
              <MoneyFold title="最近已付" count={overview.recentlyPaid.length} total={overview.recentlyPaid.reduce((sum, { amount }) => sum + amount, 0)} hint="30 天內付的，可傳付款通知。">
                <RecentPayouts paid={overview.recentlyPaid} />
              </MoneyFold>
            </section>
          )}
          {overview.margins.length > 0 && (
            <section className="stack" aria-label="各案毛利">
              <h2 className="section-title">
                各案毛利 <span className="muted">驗收前看預估，驗收後看實際</span>
              </h2>
              <ul className="group">
                {overview.margins.map((m) => (
                  <li key={m.caseId}>
                    <Link className="group__link" to={caseMarginPath(m.caseId, m.completed)}>
                      {m.completed ? <FinishedCaseMargin margin={m} /> : <ExpectedCaseMargin margin={m} />}
                      <span className="chevron" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {studio?.issuesInvoices && <UninvoicedPayments onAllCount={setUninvoicedCount} onFilled={uninvoicedFilled} open={uninvoicedOpen} onOpenChange={setUninvoicedOpen} />}
          <section className="stack" aria-label="本月已收">
            <h2 className="section-title">{monthLabel(overview.month)}已收</h2>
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
          </section>
          <LedgerExport currentMonth={overview.month} issuesInvoices={studio?.issuesInvoices ?? false} />
        </>
      )}
      <AppNav />
    </main>
  )
}

function materialsPending({ materialTrades = [] }: CaseMargin): string {
  return materialTrades.length > 0 ? `${materialTrades.map(tradeName).join('、')}材料費還沒記齊，` : ''
}

function ExpectedCaseMargin({ margin: m }: { margin: CaseMargin }) {
  const expected = expectedMargin(m.contractTotal - (m.contractTax ?? 0), m.expectedCost, m.atMost ?? false)
  return (
    <>
      <span className="group__main">
        <span className="group__title">{m.caseName}</span>
        <span className="muted">{expected ? withPercent(expected.atMost ? '預估毛利最多' : '預估毛利', expected) : '預估毛利：還算不出來'}</span>
        <span className="muted">
          {m.unknownTrades > 0 && `少算 ${m.unknownTrades} 個工種，`}
          {materialsPending(m)}已記支出 <Money amount={m.expenseTotal} />
        </span>
      </span>
      {expected && <Money amount={expected.amount} />}
    </>
  )
}

function FinishedCaseMargin({ margin: m }: { margin: CaseMargin }) {
  const revenue = m.contractTotal - (m.contractTax ?? 0)
  const actual = grossMargin(revenue, m.expenseTotal)
  const estimate = m.estimatedCost > 0 ? grossMargin(revenue, m.estimatedCost) : null
  return (
    <>
      <span className="group__main">
        <span className="group__title">{m.caseName}</span>
        <span className="muted">{withPercent('實際毛利', actual)}</span>
        <span className="muted">
          {estimate ? (
            <>
              {withPercent('預估毛利', estimate)} <Money amount={estimate.amount} />
            </>
          ) : (
            `預估毛利：${missingEstimateLabel}`
          )}
          ，{materialsPending(m)}已記支出 <Money amount={m.expenseTotal} />
        </span>
        <span className="margin-variance-link">看各工種預估成本對照</span>
      </span>
      <Money amount={actual.amount} />
    </>
  )
}

export default ReceivablesPage
