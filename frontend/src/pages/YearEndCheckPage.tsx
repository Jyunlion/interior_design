import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { YearEndCheck, YearEndExpense, YearEndList, YearEndRefund } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import LongList from '../components/LongList.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ReportYearSelect from '../components/ReportYearSelect.tsx'
import { isAnnualYear } from '../lib/annualSummary.ts'
import { formatDate, formatMoney, todayInTaipei } from '../lib/format.ts'
import { taxPeriodLabel } from '../lib/taxPeriod.ts'
import { defaultYearEndYear } from '../lib/yearEndCheck.ts'
import { laborReceiptPath } from '../lib/laborReceipts.ts'
import { usePrinting } from '../lib/usePrinting.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
import { reportsApi } from '../api/reports.ts'
import { errorMessage } from '../api/request.ts'
import { refundMethodLabel } from '../lib/refundText.ts'
import '../styles/report-phone.css'
import '../styles/year-end.css'

type Row = { key: string | number; to: string; state?: object; title: string; sub: string; amount: number }

type Check = { key: string; title: string; count: number; amount?: number; rows: Row[]; note?: string; help?: string; action?: ReactNode }

function Records({ check }: { check: Check }) {
  return (
    <div className="check-records">
      {check.note && <p className="hint">{check.note}</p>}
      {check.action}
      <LongList items={check.rows}>
        {(shown) => (
          <ul className="group">
            {shown.map((row) => (
              <li key={row.key}>
                <Link className="group__link" to={row.to} state={row.state}>
                  <span className="group__main">
                    <span className="group__title">{row.title}</span>
                    <span className="muted">{row.sub}</span>
                  </span>
                  <Money amount={row.amount} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </LongList>
      {check.help && <HelpFold topic="哪些會列進來">{check.help}</HelpFold>}
    </div>
  )
}

function CheckItem({ check, open, onToggle }: { check: Check; open: boolean; onToggle: () => void }) {
  const { title, count, amount } = check
  if (count === 0) {
    return (
      <section className="check-row check-row--done" aria-label={title}>
        <span className="check-row__mark" aria-hidden="true">
          ✓
        </span>
        <h2 className="check-row__title">{title}</h2>
        <span className="check-row__ok">都齊了</span>
      </section>
    )
  }
  return (
    <section aria-label={title}>
      <details open={open}>
        <summary
          className="check-row"
          onClick={(event) => {
            event.preventDefault()
            onToggle()
          }}
        >
          <span className="check-row__mark" aria-hidden="true" />
          <span>
            <h2 className="check-row__title">{title}</h2>
            <span className="check-row__count">{count} 筆</span>
          </span>
          {amount !== undefined && <Money amount={amount} />}
          <span className="check-row__turn" aria-hidden="true">
            ▾
          </span>
        </summary>
        <Records check={check} />
      </details>
    </section>
  )
}

function CheckList({ checks }: { checks: Check[] }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const printing = usePrinting()
  const opened = searchParams.getAll('open')
  const left = checks.filter(({ count }) => count > 0)
  const done = checks.filter(({ count }) => count === 0)

  function toggle(key: string) {
    const next = new URLSearchParams(searchParams)
    next.delete('open')
    const keys = opened.includes(key) ? opened.filter((other) => other !== key) : [...opened, key]
    keys.forEach((other) => next.append('open', other))
    setSearchParams(next, { replace: true, preventScrollReset: true })
  }

  return (
    <>
      <p className="year-end__left">{left.length === 0 ? '今年的帳都齊了' : `還有 ${left.length} 項要補`}</p>
      <ul className="check-list">
        {[...left, ...done].map((check) => (
          <li key={check.key}>
            <CheckItem check={check} open={printing || opened.includes(check.key)} onToggle={() => toggle(check.key)} />
          </li>
        ))}
      </ul>
    </>
  )
}

function expenseRows(list: YearEndList<YearEndExpense>): Row[] {
  return list.items.map((e) => ({
    key: e.expenseId,
    to: `/cases/${e.caseId}?tab=expenses`,
    title: `${e.caseName}・${e.payee}`,
    sub: [formatDate(e.spentOn), e.trade].filter(Boolean).join(' '),
    amount: e.amount,
  }))
}

function PeriodTable({ check }: { check: YearEndCheck }) {
  return (
    <section className="report-section stack" aria-label="營業稅各期">
      <h2 className="section-title">營業稅各期速覽</h2>
      <table className="report-table report-table--below">
        <thead>
          <tr>
            <th>期別</th>
            <th className="num">銷項稅額</th>
            <th className="num">進項稅額</th>
            <th className="num">估計應納</th>
          </tr>
        </thead>
        <tbody>
          {check.periods.map((period) => (
            <tr key={period.period}>
              <td>
                <Link className="close-check__period" to={`/money/tax?period=${period.period}`}>{taxPeriodLabel(period.period).replace(`${check.year} 年 `, '')}</Link>
                <span className="report-table__sub">
                  已開 {period.salesCount} 張・{formatMoney(period.salesAmount)}
                </span>
                {period.refundCount > 0 && (
                  <span className="report-table__sub">
                    折讓 {period.refundCount} 筆・{formatMoney(period.refundAmount)}
                  </span>
                )}
                {period.uninvoicedCount > 0 && <span className="report-table__sub text-warning">未開發票 {period.uninvoicedCount} 筆</span>}
              </td>
              <td className="num" data-label="銷項稅額">
                <Money amount={period.salesTax - period.refundTax} />
              </td>
              <td className="num" data-label="進項稅額">
                <Money amount={period.inputTax} />
              </td>
              <td className="num report-table__lead" data-lead="估計應納">
                <Money amount={period.estimatedTax} />
                {period.estimatedTax < 0 && <span className="report-table__sub">留抵</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">僅供申報參考，以實際開立發票為準。</p>
    </section>
  )
}

const emptyList: YearEndList<never> = { count: 0, amount: 0, items: [] }

function RefundsThisYear({ list, issuesInvoices }: { list: YearEndList<YearEndRefund>; issuesInvoices: boolean }) {
  if (list.count === 0) {
    return null
  }
  return (
    <section className="report-section stack" aria-label="今年退給業主的款項">
      <h2 className="section-title">
        今年退給業主的款項 <span className="muted">{list.count} 筆・{formatMoney(list.amount)}</span>
      </h2>
      <ul className="group">
        {list.items.map((r) => (
          <li key={r.refundId}>
            <Link className="group__link" to={`/cases/${r.caseId}/settlement`}>
              <span className="group__main">
                <span className="group__title">{r.caseName}・退還溢收</span>
                <span className="muted">
                  {formatDate(r.refundedOn)} {refundMethodLabel(r.method)}
                </span>
              </span>
              <Money amount={-r.amount} />
            </Link>
          </li>
        ))}
      </ul>
      {issuesInvoices && <p className="hint">已開發票的款項退款，記得開銷貨退回或折讓證明單，才能扣回銷項稅額。</p>}
    </section>
  )
}

function checksOf(check: YearEndCheck): Check[] {
  const overpayments = check.openOverpayments ?? emptyList
  const checks: Check[] = [
    {
      ...check.unpaidRequests,
      key: 'unpaid',
      title: '已請款未收',
      rows: check.unpaidRequests.items.map((r) => ({
        key: r.milestoneId,
        to: `/cases/${r.caseId}?tab=payments`,
        title: `${r.caseName}・${r.name}`,
        sub: `請款 ${formatDate(r.requestedOn)}${r.daysOverdue > 0 ? `・逾期 ${r.daysOverdue} 天` : ''}`,
        amount: r.amount,
      })),
      help: '年底前請了款、到今天還沒收清的，金額是尚欠。',
    },
    {
      ...overpayments,
      key: 'overpaid',
      title: '溢收還沒退給業主',
      rows: overpayments.items.map((o) => ({ key: o.caseId, to: `/cases/${o.caseId}/settlement`, title: o.caseName, sub: '到結算單記錄退款', amount: o.amount })),
      help: '到今天為止多收的工程款，例如減價變更單之後。',
    },
    { ...check.missingReceipts, key: 'receipts', title: '支出沒附收據照片', rows: expenseRows(check.missingReceipts) },
    { key: 'unassigned', title: '支出沒分到案件', count: 0, rows: [] },
    {
      ...check.unlistedPayees,
      key: 'payees',
      title: '付款對象不在師傅通訊錄',
      rows: check.unlistedPayees.items.map((p) => ({
        key: p.payee,
        to: '/crews',
        title: p.payee,
        sub: `${p.count} 筆${p.largeCount > 0 ? `・單筆超過 2 萬 ×${p.largeCount}` : ''}`,
        amount: p.paid,
      })),
      note: '有開發票的公司行號可略過。',
      help: '開扣繳憑單要對方的身分證字號與地址（系統不存）。把師傅加進通訊錄或設別名，再向本人索取。',
      action: (
        <Link className="button button--secondary" to={`/money/payees?year=${check.year}`}>
          看付款對象年度彙總
        </Link>
      ),
    },
  ]
  if (check.issuesInvoices) {
    checks.unshift({
      ...check.uninvoiced,
      key: 'uninvoiced',
      title: '收款未開發票',
      rows: check.uninvoiced.items.map((p) => ({
        key: p.paymentId,
        to: `/cases/${p.caseId}?tab=payments`,
        title: `${p.caseName}・${p.name}`,
        sub: `收款日 ${formatDate(p.paidOn)}`,
        amount: p.amount,
      })),
      help: '今年收到但發票號碼還空著的款項；標了「不用開發票」的不列。',
      action: (
        <Link className="button button--secondary" to="/money#uninvoiced">
          到收支頁填發票號碼
        </Link>
      ),
    })
    checks.push({
      ...check.missingInputInvoices,
      key: 'inputs',
      title: '支出沒填進項發票號碼',
      rows: expenseRows(check.missingInputInvoices),
      note: `有拿到開給工作室統編的發票才需要補${check.hasTaxId ? '' : '（工作室資料還沒填統編）'}。`,
      help: '不含通訊錄裡的師傅與幫業主代墊。',
    })
  }
  if (check.laborReceiptsMade && check.unsignedLaborReceipts) {
    checks.push({
      ...check.unsignedLaborReceipts,
      key: 'labor',
      title: '勞務報酬單還沒簽回',
      rows: check.unsignedLaborReceipts.items.map((receipt) => ({
        key: receipt.receiptId,
        to: laborReceiptPath(receipt.receiptId),
        state: { from: `/money/year-end?year=${check.year}&open=labor` },
        title: receipt.payee,
        sub: `${formatDate(receipt.paidOn)} 付款${receipt.count > 1 ? `・${receipt.count} 筆` : ''}`,
        amount: receipt.amount,
      })),
    })
  }
  return checks
}

function CheckBody({ check }: { check: YearEndCheck }) {
  return (
    <article className="report">
      <header className="report__head">
        <h1 className="report__title">{check.year} 年底結帳檢查</h1>
        <p className="muted">
          {formatDate(check.from)}–{formatDate(check.asOf)}
        </p>
      </header>
      <CheckList checks={checksOf(check)} />
      <RefundsThisYear list={check.refunds ?? emptyList} issuesInvoices={check.issuesInvoices} />
      {check.issuesInvoices && <PeriodTable check={check} />}
    </article>
  )
}

function YearEndCheckPage() {
  const [searchParams] = useSearchParams()
  const today = todayInTaipei()
  const requested = searchParams.get('year') ?? ''
  const year = isAnnualYear(requested, today) ? requested : defaultYearEndYear(today)
  const [check, setCheck] = useState<YearEndCheck | null>(null)
  const [error, setError] = useState('')

  useMoneyLoad(
    year,
    () => reportsApi.yearEndCheck(year),
    (loaded) => {
      setCheck(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  const shown = check && check.year === year ? check : null

  return (
    <main className="page report-page">
      <PageHeader title="年底結帳檢查" backTo="/money" />
      <div className="stack no-print">
        <ReportYearSelect year={year} today={today} />
      </div>
      <ErrorText message={error} />
      {shown && <CheckBody check={shown} />}
    </main>
  )
}

export default YearEndCheckPage
