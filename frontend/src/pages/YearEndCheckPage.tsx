import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { YearEndCheck, YearEndExpense, YearEndList, YearEndRefund } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ReportYearSelect from '../components/ReportYearSelect.tsx'
import { isAnnualYear } from '../lib/annualSummary.ts'
import { formatDate, formatMoney, todayInTaipei } from '../lib/format.ts'
import { taxPeriodLabel } from '../lib/taxPeriod.ts'
import { defaultYearEndYear, yearEndVisible } from '../lib/yearEndCheck.ts'
import { laborReceiptPath } from '../lib/laborReceipts.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
import { reportsApi } from '../api/reports.ts'
import { errorMessage } from '../api/request.ts'
import { refundMethodLabel } from '../lib/refundText.ts'

type Row = { key: string | number; to: string; state?: object; title: string; sub: string; amount: number }

function SectionTitle({ title, count, amount }: { title: string; count: number; amount?: number }) {
  return (
    <h2 className="section-title">
      {title}{' '}
      {count === 0 ? (
        <span className="close-check__ok">✓ 都齊了</span>
      ) : (
        <span className="close-check__count">
          {count} 筆{amount !== undefined && `・${formatMoney(amount)}`}
        </span>
      )}
    </h2>
  )
}

function CheckSection({ title, list, rows, hint, action }: { title: string; list: YearEndList<unknown>; rows: Row[]; hint: string; action?: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const shown = yearEndVisible(rows, expanded)
  return (
    <section className="report-section stack" aria-label={title}>
      <SectionTitle title={title} count={list.count} amount={list.amount} />
      {list.count > 0 && (
        <>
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
          {shown.length < rows.length && (
            <button type="button" className="button button--secondary" onClick={() => setExpanded(true)}>
              顯示全部 {rows.length} 筆
            </button>
          )}
          <p className="hint">{hint}</p>
          {action}
        </>
      )}
    </section>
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
      <table className="report-table">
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
              <td className="num">
                <Money amount={period.salesTax - period.refundTax} />
              </td>
              <td className="num">
                <Money amount={period.inputTax} />
              </td>
              <td className="num">
                <Money amount={period.estimatedTax} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">點期別看該期明細與 CSV；負數是留抵。僅供申報參考，以實際開立發票為準。</p>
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
      <p className="hint">
        退款在收支與報表當作負的收入。{issuesInvoices && '已開發票的款項退款，記得開銷貨退回或折讓證明單，才能扣回銷項稅額（期別速覽不會自動扣）。'}
      </p>
    </section>
  )
}

function allClear(check: YearEndCheck): boolean {
  const lists: YearEndList<unknown>[] = [check.unpaidRequests, check.missingReceipts, check.unlistedPayees, check.openOverpayments ?? emptyList]
  if (check.unsignedLaborReceipts) {
    lists.push(check.unsignedLaborReceipts)
  }
  if (check.issuesInvoices) {
    lists.push(check.uninvoiced, check.missingInputInvoices)
  }
  return lists.every((list) => list.count === 0)
}

function CheckBody({ check }: { check: YearEndCheck }) {
  return (
    <article className="report">
      <header className="report__head">
        <h1 className="report__title">{check.year} 年底結帳檢查</h1>
        <p className="muted">
          期間 {formatDate(check.from)}–{formatDate(check.asOf)}，報稅與開扣繳憑單前把下面每一區補到 ✓
        </p>
        {allClear(check) && <p className="close-check__ok">今年的帳都齊了</p>}
      </header>
      {check.issuesInvoices && (
        <CheckSection
          title="收款未開發票"
          list={check.uninvoiced}
          rows={check.uninvoiced.items.map((p) => ({
            key: p.paymentId,
            to: `/cases/${p.caseId}?tab=payments`,
            title: `${p.caseName}・${p.name}`,
            sub: `收款日 ${formatDate(p.paidOn)}`,
            amount: p.amount,
          }))}
          hint="今年收到但發票號碼還空著的款項（標了「不用開發票」的不列）。"
          action={
            <Link className="button button--secondary" to="/money#uninvoiced">
              到收支頁填發票號碼
            </Link>
          }
        />
      )}
      <CheckSection
        title="已請款未收"
        list={check.unpaidRequests}
        rows={check.unpaidRequests.items.map((r) => ({
          key: r.milestoneId,
          to: `/cases/${r.caseId}?tab=payments`,
          title: `${r.caseName}・${r.name}`,
          sub: `請款 ${formatDate(r.requestedOn)}${r.daysOverdue > 0 ? `・逾期 ${r.daysOverdue} 天` : ''}`,
          amount: r.amount,
        }))}
        hint="年底前請了款、到今天還沒收清的，金額是尚欠。"
      />
      <CheckSection
        title="溢收還沒退給業主"
        list={check.openOverpayments ?? emptyList}
        rows={(check.openOverpayments ?? emptyList).items.map((o) => ({
          key: o.caseId,
          to: `/cases/${o.caseId}/settlement`,
          title: o.caseName,
          sub: '到結算單記錄退款',
          amount: o.amount,
        }))}
        hint="到今天為止多收的工程款（例如減價變更單之後），退了就在結算單記錄退款。"
      />
      <RefundsThisYear list={check.refunds ?? emptyList} issuesInvoices={check.issuesInvoices} />
      <CheckSection
        title="支出沒附收據照片"
        list={check.missingReceipts}
        rows={expenseRows(check.missingReceipts)}
        hint="今年的支出還沒有收據或發票照片，點進案件支出補拍。"
      />
      <section className="report-section stack" aria-label="支出沒分到案件">
        <SectionTitle title="支出沒分到案件" count={0} />
      </section>
      {check.issuesInvoices && (
        <CheckSection
          title="支出沒填進項發票號碼"
          list={check.missingInputInvoices}
          rows={expenseRows(check.missingInputInvoices)}
          hint={`不含通訊錄裡的師傅與幫業主代墊；有拿到開給工作室統編的發票才需要補${check.hasTaxId ? '' : '（工作室資料還沒填統編）'}。`}
        />
      )}
      <CheckSection
        title="付款對象不在師傅通訊錄"
        list={check.unlistedPayees}
        rows={check.unlistedPayees.items.map((p) => ({
          key: p.payee,
          to: '/crews',
          title: p.payee,
          sub: `${p.count} 筆${p.largeCount > 0 ? `・單筆超過 2 萬 ×${p.largeCount}` : ''}`,
          amount: p.paid,
        }))}
        hint="開扣繳憑單要對方的身分證字號與地址（系統不存）。把師傅加進通訊錄或設別名，再向本人索取；有開發票的公司行號可略過。"
        action={
          <Link className="button button--secondary" to={`/money/payees?year=${check.year}`}>
            看付款對象年度彙總
          </Link>
        }
      />
      {Boolean(check.laborReceiptsMade) && check.unsignedLaborReceipts && (
        <CheckSection
          title="勞務報酬單還沒簽回"
          list={check.unsignedLaborReceipts}
          rows={check.unsignedLaborReceipts.items.map((receipt) => ({
            key: receipt.receiptId,
            to: laborReceiptPath(receipt.receiptId),
            state: { from: `/money/year-end?year=${check.year}` },
            title: receipt.payee,
            sub: `${formatDate(receipt.paidOn)} 付款${receipt.count > 1 ? `・${receipt.count} 筆` : ''}`,
            amount: receipt.amount,
          }))}
          hint="拿到簽好的紙本後，點進去按「簽回了」。"
        />
      )}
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
      <div className="stack">
        <ReportYearSelect year={year} today={today} />
      </div>
      <ErrorText message={error} />
      {shown && <CheckBody check={shown} />}
    </main>
  )
}

export default YearEndCheckPage
