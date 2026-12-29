import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { MonthlyReport, ReportAcceptedCase } from '../api/types.ts'
import CaseCell from '../components/CaseCell.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import LongList from '../components/LongList.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PeriodStepper from '../components/PeriodStepper.tsx'
import ReportAmount from '../components/ReportAmount.tsx'
import ReportStudioHeader from '../components/ReportStudioHeader.tsx'
import StudioCostSummary from '../components/StudioCostSummary.tsx'
import { caseLookbackPath } from '../lib/caseLookbackPath.ts'
import { monthDay } from '../lib/dateText.ts'
import { acceptedCaseMargins, acceptedCaseTotals, type AcceptedCaseMargins, quotedMarginName, unfinishedCostsText } from '../lib/expenses.ts'
import { formatDate, formatMoney, todayInTaipei } from '../lib/format.ts'
import { paymentMethodLabel } from '../lib/payments.ts'
import { monthChoices } from '../lib/reportPeriods.ts'
import { monthTitle } from '../lib/siteDiary.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
import { reportsApi } from '../api/reports.ts'
import { acceptedMarginsExportUrl } from '../api/exportUrls.ts'
import { errorMessage } from '../api/request.ts'
import type { Margin } from '../lib/profitDrop.ts'
import { paymentMethodText } from '../lib/paymentText.ts'
import '../styles/report-phone.css'

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/

function Summary({ report }: { report: MonthlyReport }) {
  return (
    <dl className="report-summary" aria-label="月報摘要">
      <div>
        <dt>本月收款</dt>
        <dd>
          <Money amount={report.received} />
          {(report.refunded ?? 0) > 0 && (
            <span className="muted report-summary__note">
              已扣業主退款 <Money amount={report.refunded ?? 0} />
            </span>
          )}
          {(report.advanceIn ?? 0) > 0 && (
            <span className="muted report-summary__note">
              其中代墊款收回 <Money amount={report.advanceIn ?? 0} />
            </span>
          )}
        </dd>
      </div>
      <div>
        <dt>本月支出（依付款日）</dt>
        <dd>
          <Money amount={report.spent} />
          {(report.advanceOut ?? 0) > 0 && (
            <span className="muted report-summary__note">
              其中幫業主代墊 <Money amount={report.advanceOut ?? 0} />
            </span>
          )}
        </dd>
      </div>
      <div className="report-summary__total">
        <dt>本月收到減付出</dt>
        <dd>
          <Money amount={report.net} />
        </dd>
      </div>
      <StudioCostSummary period="本月" total={report.studioCostTotal ?? 0} after={report.afterStudioCosts ?? report.net} />
      <div>
        <dt>本月發生未付</dt>
        <dd>
          <Money amount={report.unpaid} />
        </dd>
      </div>
      <div>
        <dt>期末應收（已請款未收）</dt>
        <dd>
          <Money amount={report.outstanding} />
          {report.overdue > 0 && (
            <span className="text-danger report-summary__note">
              其中逾期 <Money amount={report.overdue} />
            </span>
          )}
        </dd>
      </div>
      <div>
        <dt>保留款可請款</dt>
        <dd>
          <Money amount={report.retentionDue} />
        </dd>
      </div>
    </dl>
  )
}

function ReportSection({ title, note, empty, children }: { title: string; note?: string; empty?: string; children?: ReactNode }) {
  return (
    <section className="report-section" aria-label={title}>
      <h2 className="section-title">
        {title} {note && <span className="muted">{note}</span>}
      </h2>
      {empty ? <p className="empty">{empty}</p> : children}
    </section>
  )
}

type MarginCellProps = { label: string; margin: Margin | null; atMost?: boolean; unfinished?: boolean; cost: number; costLabel: string; danger?: boolean }

function MarginCell({ label, margin, atMost = false, unfinished = false, cost, costLabel, danger }: MarginCellProps) {
  return (
    <td className={`num${danger ? ' text-danger' : ''}`} data-label={label}>
      {atMost && '最多 '}
      {unfinished && '約 '}
      {margin ? <ReportAmount value={margin.amount} /> : <span className="muted">沒填成本</span>}
      {unfinished && <span className="report-table__sub text-warning">{unfinishedCostsText}</span>}
      {margin && margin.percent !== null && <span className="report-table__sub">{margin.percent}%</span>}
      <span className="report-table__sub">
        {costLabel} <ReportAmount value={cost} />
      </span>
    </td>
  )
}

function AcceptedCaseCells({ totals, estimatedCost, expenseTotal }: { totals: AcceptedCaseMargins; estimatedCost: number; expenseTotal: number }) {
  return (
    <>
      <MarginCell label={quotedMarginName} margin={totals.estimate} atMost={totals.estimate?.atMost} cost={estimatedCost} costLabel="成本" />
      <MarginCell label="實際毛利" margin={totals.actual} unfinished={!totals.complete} cost={expenseTotal} costLabel="支出" danger={totals.overCost} />
    </>
  )
}

function AcceptedCases({ month, cases }: { month: string; cases: ReportAcceptedCase[] }) {
  const totals = acceptedCaseTotals(cases)
  return (
    <ReportSection title="本月驗收案件毛利" empty={cases.length === 0 ? '本月沒有驗收的案件。' : undefined}>
      <table className="report-table report-table--below">
        <thead>
          <tr>
            <th>案件</th>
            <th className="num">合約</th>
            <th className="num">{quotedMarginName}</th>
            <th className="num">實際毛利</th>
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => (
            <tr key={c.caseId}>
              <td>
                <Link className="report-table__case" to={caseLookbackPath(c.caseId)}>
                  {c.caseName}
                </Link>
                <span className="report-table__sub">{monthDay(c.acceptedOn)} 驗收</span>
                {c.missingCostItems > 0 && c.estimatedCost > 0 && <span className="report-table__sub">{c.missingCostItems} 項沒填成本</span>}
              </td>
              <td className="num report-table__lead" data-lead="合約">
                <ReportAmount value={c.contractTotal} />
              </td>
              <AcceptedCaseCells totals={acceptedCaseMargins(c)} estimatedCost={c.estimatedCost} expenseTotal={c.expenseTotal} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>合計</th>
            <td className="num report-table__lead" data-lead="合約">
              <ReportAmount value={totals.contractTotal} />
            </td>
            <AcceptedCaseCells totals={totals} estimatedCost={totals.estimatedCost} expenseTotal={totals.expenseTotal} />
          </tr>
        </tfoot>
      </table>
      <HelpFold topic="毛利怎麼算">照報價與變更單填的成本算；實際毛利用實際支出算，還沒記齊的先照報價成本、談好的工錢扣。</HelpFold>
      {totals.uncostedCases > 0 && <p className="hint">有 {totals.uncostedCases} 個案件報價沒填成本，報價毛利不列合計。</p>}
      <a className="button button--secondary button--small no-print" href={acceptedMarginsExportUrl(month)} download>
        下載驗收案件毛利 CSV
      </a>
    </ReportSection>
  )
}

function ReportBody({ report }: { report: MonthlyReport }) {
  return (
    <article className="report">
      <header className="report__head">
        <ReportStudioHeader studio={report.studio} />
        <h1 className="report__title">{monthTitle(report.month)} 收支月報</h1>
        <p className="muted">
          {formatDate(report.from)}–{formatDate(report.to)}・單位：新台幣元
        </p>
      </header>
      <Summary report={report} />

      <ReportSection title="各案本月現金毛利" empty={report.cases.length === 0 ? '本月沒有收款或支出。' : undefined}>
        <table className="report-table report-table--below">
          <thead>
            <tr>
              <th>案件</th>
              <th className="num">收款</th>
              <th className="num">支出</th>
              <th className="num">淨額</th>
            </tr>
          </thead>
          <tbody>
            {report.cases.map((c) => (
              <tr key={c.caseId}>
                <td>{c.caseName}</td>
                <td className="num" data-label="收款">
                  <ReportAmount value={c.received} />
                </td>
                <td className="num" data-label="支出">
                  <ReportAmount value={c.spent} />
                </td>
                <td className={`num report-table__lead${c.net < 0 ? ' text-danger' : ''}`} data-lead="淨額">
                  <ReportAmount value={c.net} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>合計</th>
              <td className="num" data-label="收款">
                <ReportAmount value={report.received} />
              </td>
              <td className="num" data-label="支出">
                <ReportAmount value={report.spent} />
              </td>
              <td className="num report-table__lead" data-lead="淨額">
                <ReportAmount value={report.net} />
              </td>
            </tr>
          </tfoot>
        </table>
      </ReportSection>

      {(report.studioCosts ?? []).length > 0 && (
        <ReportSection title="工作室開銷" note="不算在任何案件裡">
          <table className="report-table">
            <thead>
              <tr>
                <th className="date">日期</th>
                <th>名稱</th>
                <th className="num">金額</th>
              </tr>
            </thead>
            <tbody>
              {(report.studioCosts ?? []).map((cost) => (
                <tr key={`${cost.costId}-${cost.on}`}>
                  <td className="date">{monthDay(cost.on)}</td>
                  <td>{cost.name}</td>
                  <td className="num">
                    <ReportAmount value={cost.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={2}>合計</th>
                <td className="num">
                  <ReportAmount value={report.studioCostTotal ?? 0} />
                </td>
              </tr>
            </tfoot>
          </table>
        </ReportSection>
      )}

      <AcceptedCases month={report.month} cases={report.acceptedCases ?? []} />

      <ReportSection title="收款明細" empty={report.collections.length === 0 ? '本月沒有收款。' : undefined}>
        <LongList items={report.collections}>
          {(shown) => (
            <table className="report-table report-table--receipts">
              <thead>
                <tr>
                  <th className="date">日期</th>
                  <th>案件・款項</th>
                  <th>發票／收據</th>
                  <th className="num">金額</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.refundId ? `refund-${c.refundId}` : c.milestoneId}>
                    <td className="date">{monthDay(c.paidOn)}</td>
                    <CaseCell caseName={c.caseName} detail={c.name}>
                      {c.advance && <span className="report-table__sub">代墊款收回</span>}
                      {c.refundId && <span className="report-table__sub">退給業主（收入減項）</span>}
                      {c.clientName && <span className="report-table__sub">{c.clientName}</span>}
                    </CaseCell>
                    <td className="report-table__receipt" data-label="發票／收據">
                      {c.receiptNo || <span className="muted">{c.refundId ? '—' : c.invoiceNotNeeded ? '不用開' : '未填'}</span>}
                      {paymentMethodText(c) && <span className="report-table__sub">{paymentMethodText(c)}</span>}
                    </td>
                    <td className="num">
                      <ReportAmount value={c.paidAmount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </LongList>
      </ReportSection>

      {(report.receivedByMethod ?? []).length > 0 && (
        <ReportSection title="收款依付款方式">
          <table className="report-table">
            <thead>
              <tr>
                <th>付款方式</th>
                <th className="num">筆數</th>
                <th className="num">金額</th>
              </tr>
            </thead>
            <tbody>
              {(report.receivedByMethod ?? []).map((total) => (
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
                <td className="num">{report.collections.length}</td>
                <td className="num">
                  <ReportAmount value={report.received} />
                </td>
              </tr>
            </tfoot>
          </table>
        </ReportSection>
      )}

      {report.studio.issuesInvoices && (
        <ReportSection title="還沒開發票" empty={(report.uninvoicedCount ?? 0) === 0 ? '本月收款都開好發票了。' : undefined}>
          <p>
            {report.uninvoicedCount} 筆，共 <ReportAmount value={report.uninvoicedTotal ?? 0} /> 元
          </p>
        </ReportSection>
      )}

      <ReportSection title="支出依對象" note="依付款日" empty={report.payees.length === 0 ? '本月沒有付出的支出。' : undefined}>
        <LongList items={report.payees}>
          {(shown) => (
            <table className="report-table">
              <thead>
                <tr>
                  <th>對象</th>
                  <th>工種</th>
                  <th className="num">筆數</th>
                  <th className="num">金額</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={`${p.payee}|${p.trade}`}>
                    <td>{p.payee}</td>
                    <td>{p.trade}</td>
                    <td className="num">{p.count}</td>
                    <td className="num">
                      <ReportAmount value={p.amount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </LongList>
      </ReportSection>

      <ReportSection title="支出明細" note="依付款日" empty={report.expenses.length === 0 ? '本月沒有付出的支出。' : undefined}>
        <LongList items={report.expenses}>
          {(shown) => (
            <table className="report-table">
              <thead>
                <tr>
                  <th className="date">付款日</th>
                  <th>案件・對象</th>
                  <th className="num">金額</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.expenseId}>
                    <td className="date">{monthDay(e.paidOn)}</td>
                    <CaseCell caseName={e.caseName} detail={[e.payee, e.trade].filter(Boolean).join(' ')}>
                      {e.advance && <span className="report-table__sub">代墊（向業主請款）</span>}
                      {e.spentOn !== e.paidOn && <span className="report-table__sub">支出日 {monthDay(e.spentOn)}</span>}
                    </CaseCell>
                    <td className="num">
                      <ReportAmount value={e.amount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </LongList>
      </ReportSection>

      {(report.depositMoves ?? []).length > 0 && (
        <ReportSection title="押金" note={`不算收支：付出 ${formatMoney(report.depositsPaid ?? 0)}、退回 ${formatMoney(report.depositsRefunded ?? 0)}`}>
          <table className="report-table">
            <thead>
              <tr>
                <th className="date">日期</th>
                <th>案件・對象</th>
                <th className="num">金額</th>
              </tr>
            </thead>
            <tbody>
              {(report.depositMoves ?? []).map((m) => (
                <tr key={`${m.depositId}-${m.refund ? 'refund' : 'paid'}`}>
                  <td className="date">{monthDay(m.on)}</td>
                  <CaseCell caseName={m.caseName} detail={m.payee}>
                    <span className="report-table__sub">{m.refund ? (m.withheld > 0 ? `退回押金，被扣 ${formatMoney(m.withheld)}` : '退回押金') : '付出押金'}</span>
                  </CaseCell>
                  <td className="num">
                    <ReportAmount value={m.refund ? m.amount : -m.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ReportSection>
      )}

      <ReportSection title="本月發生未付" note={`依支出日，計至 ${monthDay(report.asOf)} 未付`} empty={report.unpaidExpenses.length === 0 ? '本月發生的支出都付清了。' : undefined}>
        <LongList items={report.unpaidExpenses}>
          {(shown) => (
            <table className="report-table">
              <thead>
                <tr>
                  <th className="date">支出日</th>
                  <th>案件・對象</th>
                  <th className="num">金額</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.expenseId}>
                    <td className="date">{monthDay(e.spentOn)}</td>
                    <CaseCell caseName={e.caseName} detail={[e.payee, e.trade].filter(Boolean).join(' ')}>
                      {e.paidOn ? <span className="report-table__sub">之後於 {monthDay(e.paidOn)} 付清</span> : <span className="report-table__sub text-danger">未付</span>}
                    </CaseCell>
                    <td className="num">
                      <ReportAmount value={e.amount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </LongList>
      </ReportSection>

      <ReportSection title="期末應收" note={`計至 ${formatDate(report.asOf)}`} empty={report.receivables.length === 0 ? '沒有已請款未收的款項。' : undefined}>
        <table className="report-table">
          <thead>
            <tr>
              <th className="date">請款日</th>
              <th>案件・款項</th>
              <th className="num">金額</th>
            </tr>
          </thead>
          <tbody>
            {report.receivables.map((r) => (
              <tr key={r.milestoneId}>
                <td className="date">{formatDate(r.requestedAt)}</td>
                <CaseCell caseName={r.caseName} detail={r.name}>
                  <span className={`report-table__sub${r.status === 'overdue' ? ' text-danger' : ''}`}>
                    {r.status === 'overdue' ? '逾期' : r.status === 'partial' ? '部分收款' : '已請款'}
                    {r.daysOutstanding >= 0 && `，${r.daysOutstanding} 天`}
                    {(r.paidAmount ?? 0) > 0 && `，已收 ${formatMoney(r.paidAmount ?? 0)}`}
                  </span>
                </CaseCell>
                <td className="num">
                  <ReportAmount value={r.amount} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ReportSection>

      {report.retention.length > 0 && (
        <ReportSection title="保留款可請款" note="驗收後約定月數已到、尚未請款">
          <table className="report-table">
            <thead>
              <tr>
                <th className="date">可請款日</th>
                <th>案件・款項</th>
                <th className="num">金額</th>
              </tr>
            </thead>
            <tbody>
              {report.retention.map((r) => (
                <tr key={r.milestoneId}>
                  <td className="date">{formatDate(r.dueOn)}</td>
                  <CaseCell caseName={r.caseName} detail={r.name} />
                  <td className="num">
                    <ReportAmount value={r.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ReportSection>
      )}
    </article>
  )
}

function MonthlyReportPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const today = todayInTaipei()
  const requested = searchParams.get('month') ?? ''
  const month = monthPattern.test(requested) ? requested : today.slice(0, 7)
  const [report, setReport] = useState<MonthlyReport | null>(null)
  const [error, setError] = useState('')

  useMoneyLoad(
    month,
    () => reportsApi.monthlyReport(month),
    (loaded) => {
      setReport(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  return (
    <main className="page report-page">
      <PageHeader
        title="月報"
        backTo="/money"
        actions={
          <button type="button" className="button button--secondary button--small" onClick={() => window.print()} disabled={!report}>
            列印／存 PDF
          </button>
        }
      />
      <PeriodStepper label="月份" unit="個月" value={month} newestFirst={monthChoices(today, month)} onChange={(picked) => setSearchParams({ month: picked }, { replace: true })} />
      <ErrorText message={error} />
      {report && report.month === month && <ReportBody report={report} />}
    </main>
  )
}

export default MonthlyReportPage
