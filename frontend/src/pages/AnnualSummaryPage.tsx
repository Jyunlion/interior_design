import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { AnnualMonth, AnnualSummary } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import MoneyTrend, { TrendBars } from '../components/money/MoneyTrend.tsx'
import ReportResult, { type ReportFlow } from '../components/money/ReportResult.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ReportAmount from '../components/ReportAmount.tsx'
import ReportStudioHeader from '../components/ReportStudioHeader.tsx'
import ReportYearSelect from '../components/ReportYearSelect.tsx'
import { defaultAnnualYear, isAnnualYear } from '../lib/annualSummary.ts'
import { caseMarginPath } from '../lib/casePlaces.ts'
import { monthName } from '../lib/dateText.ts'
import { unfinishedCostsText } from '../lib/expenses.ts'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { paymentMethodLabel } from '../lib/payments.ts'
import { monthResultText } from '../lib/monthTrend.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
import { reportsApi } from '../api/reports.ts'
import { annualSummaryExportUrl } from '../api/exportUrls.ts'
import { errorMessage } from '../api/request.ts'
import '../styles/report-phone.css'

function NetCell({ value, lead, unfinished = false }: { value: number; lead?: string; unfinished?: boolean }) {
  return (
    <td className={`num${lead ? ' report-table__lead' : ''}${value < 0 ? ' text-danger' : ''}`} data-lead={lead}>
      <ReportAmount value={value} />
      {unfinished && <span className="report-table__sub text-warning">{unfinishedCostsText}</span>}
    </td>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="report-section" aria-label={title}>
      <h2 className="section-title">
        {title} {note && <span className="muted">{note}</span>}
      </h2>
      {children}
    </section>
  )
}

const monthActive = ({ received, spent, studioCosts = 0 }: AnnualMonth) => received !== 0 || spent !== 0 || studioCosts !== 0

function YearTrend({ months }: { months: AnnualMonth[] }) {
  return (
    <MoneyTrend label="每月收支長條圖" months={months}>
      {(month, peak) =>
        monthActive(month) ? (
          <Link key={month.month} className="money-trend__month" to={`/money/report?month=${month.month}`} aria-label={`${monthResultText(month)}，看月報`}>
            <TrendBars month={month} peak={peak} />
            <span>{Number(month.month.slice(5))}</span>
          </Link>
        ) : (
          <span key={month.month} className="money-trend__month money-trend__month--quiet" aria-hidden="true">
            <TrendBars month={month} peak={peak} />
            <span>{Number(month.month.slice(5))}</span>
          </span>
        )
      }
    </MoneyTrend>
  )
}

function Summary({ summary }: { summary: AnnualSummary }) {
  const unfinished = summary.cases.filter(({ costsIncomplete }) => costsIncomplete).length
  const studioCosts = summary.studioCosts ?? 0
  const afterStudioCosts = summary.afterStudioCosts ?? summary.net
  const flows: ReportFlow[] = [
    { key: 'received', label: '全年收款', amount: summary.received, notes: [{ label: '其中代墊款收回', amount: summary.advanceIn }] },
    { key: 'spent', label: '全年已付支出', amount: summary.spent, notes: [{ label: '其中幫業主代墊', amount: summary.advanceOut }] },
  ]
  return (
    <ReportResult
      name="全年合計"
      label="全年現金毛利"
      amount={summary.net}
      warning={unfinished > 0 ? `${unfinished} 案${unfinishedCostsText}` : undefined}
      flows={flows}
      barred={false}
      figures={
        studioCosts > 0
          ? [
              { label: '全年工作室開銷', amount: studioCosts },
              { label: '扣掉工作室開銷後', amount: afterStudioCosts, danger: afterStudioCosts < 0 },
            ]
          : []
      }
    >
      {summary.months.some(monthActive) && <YearTrend months={summary.months} />}
    </ReportResult>
  )
}

function MonthsTable({ summary }: { summary: AnnualSummary }) {
  return (
    <table className="report-table report-table--months">
      <thead>
        <tr>
          <th>月份</th>
          <th className="num">收款</th>
          <th className="num">已付支出</th>
          <th className="num">現金毛利</th>
        </tr>
      </thead>
      <tbody>
        {summary.months.map((month) => (
          <tr key={month.month} className={monthActive(month) ? undefined : 'print-row'}>
            <td>{monthName(month.month)}</td>
            <td className="num">
              <ReportAmount value={month.received} />
            </td>
            <td className="num">
              <ReportAmount value={month.spent} />
            </td>
            <NetCell value={month.net} />
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>合計</th>
          <td className="num">
            <ReportAmount value={summary.received} />
          </td>
          <td className="num">
            <ReportAmount value={summary.spent} />
          </td>
          <NetCell value={summary.net} />
        </tr>
      </tfoot>
    </table>
  )
}

function StudioCostsTable({ summary }: { summary: AnnualSummary }) {
  return (
    <table className="report-table report-table--months">
      <thead>
        <tr>
          <th>月份</th>
          <th className="num">現金毛利</th>
          <th className="num">工作室開銷</th>
          <th className="num">扣掉後</th>
        </tr>
      </thead>
      <tbody>
        {summary.months.map((month) => (
          <tr key={month.month} className={monthActive(month) ? undefined : 'print-row'}>
            <td>{monthName(month.month)}</td>
            <NetCell value={month.net} />
            <td className="num">
              <ReportAmount value={month.studioCosts ?? 0} />
            </td>
            <NetCell value={month.afterStudioCosts ?? month.net} />
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>合計</th>
          <NetCell value={summary.net} />
          <td className="num">
            <ReportAmount value={summary.studioCosts ?? 0} />
          </td>
          <NetCell value={summary.afterStudioCosts ?? summary.net} />
        </tr>
      </tfoot>
    </table>
  )
}

function MethodsTable({ summary }: { summary: AnnualSummary }) {
  const count = summary.receivedByMethod.reduce((sum, total) => sum + total.count, 0)
  return (
    <table className="report-table">
      <thead>
        <tr>
          <th>付款方式</th>
          <th className="num">筆數</th>
          <th className="num">金額</th>
        </tr>
      </thead>
      <tbody>
        {summary.receivedByMethod.map((total) => (
          <tr key={total.method || 'unrecorded'}>
            <td>{paymentMethodLabel(total.method)}</td>
            <td className="num">{total.count}</td>
            <td className="num">
              <ReportAmount value={total.amount} />
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>合計</th>
          <td className="num">{count}</td>
          <td className="num">
            <ReportAmount value={summary.received} />
          </td>
        </tr>
      </tfoot>
    </table>
  )
}

function CasesTable({ summary }: { summary: AnnualSummary }) {
  const contracts = summary.cases.reduce((sum, c) => sum + c.contractTotal, 0)
  return (
    <table className="report-table report-table--below">
      <thead>
        <tr>
          <th>案件・合約（含稅）</th>
          <th className="num">收款</th>
          <th className="num">已付支出</th>
          <th className="num">現金毛利</th>
        </tr>
      </thead>
      <tbody>
        {summary.cases.map((c) => (
          <tr key={c.caseId}>
            <td>
              <Link className="report-table__case" to={caseMarginPath(c.caseId, c.accepted ?? false)}>
                {c.caseName}
              </Link>
              <span className="report-table__sub">
                合約 <ReportAmount value={c.contractTotal} />
              </span>
            </td>
            <td className="num" data-label="收款">
              <ReportAmount value={c.received} />
            </td>
            <td className="num" data-label="已付支出">
              <ReportAmount value={c.spent} />
            </td>
            <NetCell lead="現金毛利" value={c.net} unfinished={c.costsIncomplete} />
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>
            合計
            <span className="report-table__sub">
              合約 <ReportAmount value={contracts} />
            </span>
          </th>
          <td className="num" data-label="收款">
            <ReportAmount value={summary.received} />
          </td>
          <td className="num" data-label="已付支出">
            <ReportAmount value={summary.spent} />
          </td>
          <NetCell lead="現金毛利" value={summary.net} />
        </tr>
      </tfoot>
    </table>
  )
}

function SummaryBody({ summary }: { summary: AnnualSummary }) {
  return (
    <article className="report">
      <header className="report__head">
        <ReportStudioHeader studio={summary.studio} />
        <h1 className="report__title">{summary.year} 年度收支總表</h1>
        <p className="muted">
          期間 {formatDate(summary.from)}–{formatDate(summary.asOf)}，收款依收款日、支出依付款日；單位：新台幣元
        </p>
      </header>
      <Summary summary={summary} />
      <Section title="每月收支" note="現金毛利 = 收款 − 已付支出">
        <MonthsTable summary={summary} />
      </Section>
      {(summary.studioCosts ?? 0) > 0 && (
        <Section title="工作室開銷" note="不算在任何案件裡">
          <StudioCostsTable summary={summary} />
        </Section>
      )}
      {summary.receivedByMethod.length > 0 && (
        <Section title="收款依付款方式">
          <MethodsTable summary={summary} />
        </Section>
      )}
      <Section title="各案本年收支" note="本年有收款或已付支出的案件">
        {summary.cases.length === 0 ? <p className="empty">這一年沒有收款或已付支出。</p> : <CasesTable summary={summary} />}
      </Section>
      <a className="button button--secondary no-print" href={annualSummaryExportUrl(summary.year)} download>
        下載年度 CSV
      </a>
      <Link className="button button--secondary no-print" to={`/money/payees?year=${summary.year}`}>
        各師傅與廠商付了多少（扣繳憑單）
      </Link>
    </article>
  )
}

function AnnualSummaryPage() {
  const [searchParams] = useSearchParams()
  const today = todayInTaipei()
  const requested = searchParams.get('year') ?? ''
  const year = isAnnualYear(requested, today) ? requested : defaultAnnualYear(today)
  const [summary, setSummary] = useState<AnnualSummary | null>(null)
  const [error, setError] = useState('')

  useMoneyLoad(
    year,
    () => reportsApi.annualSummary(year),
    (loaded) => {
      setSummary(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  const shown = summary && summary.year === year ? summary : null

  return (
    <main className="page report-page">
      <PageHeader
        title="年度收支總表"
        backTo="/money"
        actions={
          <button type="button" className="button button--secondary button--small" onClick={() => window.print()} disabled={!shown}>
            列印／存 PDF
          </button>
        }
      />
      <ReportYearSelect year={year} today={today} />
      <ErrorText message={error} />
      {shown && <SummaryBody summary={shown} />}
    </main>
  )
}

export default AnnualSummaryPage
