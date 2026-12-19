import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, errorMessage, payeeAnnualExportUrl } from '../api/client.ts'
import type { PayeeAnnual, PayeeAnnualRow } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ReportStudioHeader from '../components/ReportStudioHeader.tsx'
import { annualYearOptions, defaultAnnualYear, isAnnualYear } from '../lib/annualSummary.ts'
import { formatDate, todayInTaipei } from '../lib/format.ts'

const numberFormat = new Intl.NumberFormat('zh-TW', {
  maximumFractionDigits: 0,
})

function Totals({ payees }: { payees: PayeeAnnual }) {
  return (
    <dl className="report-summary" aria-label="全年合計">
      <div>
        <dt>付款對象</dt>
        <dd>{payees.payees.length} 位</dd>
      </div>
      <div>
        <dt>已付筆數</dt>
        <dd>
          {payees.count} 筆{payees.largeCount > 0 && <span className="muted report-summary__note">單筆超過 2 萬 {payees.largeCount} 筆</span>}
        </dd>
      </div>
      <div className="report-summary__total">
        <dt>全年已付總額</dt>
        <dd>
          <Money amount={payees.paid} />
          {payees.advance > 0 && (
            <span className="muted report-summary__note">
              其中幫業主代墊 <Money amount={payees.advance} />
            </span>
          )}
        </dd>
      </div>
    </dl>
  )
}

function ExpenseTable({ row }: { row: PayeeAnnualRow }) {
  return (
    <div className="group__item">
      <table className="report-table" aria-label={`${row.name} 的付款明細`}>
        <thead>
          <tr>
            <th>付款日</th>
            <th>案件・備註</th>
            <th className="num">金額</th>
          </tr>
        </thead>
        <tbody>
          {row.expenses.map((expense) => (
            <tr key={expense.expenseId}>
              <td className="date">{formatDate(expense.paidOn)}</td>
              <td>
                {expense.caseName}
                {[expense.payee !== row.name && expense.payee, expense.trade, expense.note, expense.advance && '幫業主代墊']
                  .filter(Boolean)
                  .map((sub, index) => (
                    <span key={index} className="report-table__sub">
                      {sub}
                    </span>
                  ))}
              </td>
              <td className="num">
                <span className="money">{numberFormat.format(expense.amount)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {row.crewId > 0 && (
        <Link className="button button--secondary button--small no-print" to={`/crews/${row.crewId}`}>
          看師傅資料
        </Link>
      )}
    </div>
  )
}

function PayeeItem({ row, open, onToggle }: { row: PayeeAnnualRow; open: boolean; onToggle: () => void }) {
  const details = [row.trades.join('、'), row.aliases.length > 0 && `也記作 ${row.aliases.join('、')}`].filter(Boolean).join('・')
  return (
    <li>
      <button type="button" className="list__button" aria-expanded={open} onClick={onToggle}>
        <span className="group__main">
          <span className="group__title">{row.name}</span>
          {details && <span className="muted">{details}</span>}
          {row.largeCount > 0 && <span className="badge">單筆超過 2 萬 ×{row.largeCount}</span>}
        </span>
        <span className="group__aside">
          <Money amount={row.paid} />
          <span className="muted">{row.count} 筆</span>
          {row.advance > 0 && (
            <span className="muted">
              其中代墊 <Money amount={row.advance} />
            </span>
          )}
        </span>
      </button>
      {open && <ExpenseTable row={row} />}
    </li>
  )
}

function PayeeList({ payees }: { payees: PayeeAnnual }) {
  const [openKey, setOpenKey] = useState('')
  if (payees.payees.length === 0) {
    return <p className="empty">這一年沒有已付支出。</p>
  }
  return (
    <ul className="group" aria-label="各付款對象">
      {payees.payees.map((row) => (
        <PayeeItem key={row.key} row={row} open={openKey === row.key} onToggle={() => setOpenKey(openKey === row.key ? '' : row.key)} />
      ))}
    </ul>
  )
}

function PayeeBody({ payees }: { payees: PayeeAnnual }) {
  return (
    <article className="report">
      <header className="report__head">
        <ReportStudioHeader studio={payees.studio} />
        <h1 className="report__title">{payees.year} 年度付款對象彙總</h1>
        <p className="muted">
          期間 {formatDate(payees.from)}–{formatDate(payees.asOf)}
          ，只算已付且依付款日，與年度收支總表相同；師傅的本名與別名合併成一列
        </p>
      </header>
      <Totals payees={payees} />
      <p className="notice">僅供準備扣繳憑單參考，所得類別與扣繳請洽記帳士。</p>
      <section className="report-section" aria-label="各付款對象">
        <h2 className="section-title">
          各付款對象 <span className="muted">點一列看明細</span>
        </h2>
        <PayeeList payees={payees} />
        <p className="hint no-print">同一位師傅寫法不同而被分成兩列時，到師傅頁加上別名即可合併。</p>
      </section>
      <a className="button button--secondary no-print" href={payeeAnnualExportUrl(payees.year)} download>
        下載付款對象 CSV
      </a>
    </article>
  )
}

function PayeeAnnualPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const today = todayInTaipei()
  const requested = searchParams.get('year') ?? ''
  const year = isAnnualYear(requested, today) ? requested : defaultAnnualYear(today)
  const options = annualYearOptions(today)
  const [payees, setPayees] = useState<PayeeAnnual | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api
      .payeeAnnual(year)
      .then((loaded) => {
        if (active) {
          setPayees(loaded)
          setError('')
        }
      })
      .catch((failure) => {
        if (active) {
          setPayees(null)
          setError(errorMessage(failure))
        }
      })
    return () => {
      active = false
    }
  }, [year])

  const shown = payees && payees.year === year ? payees : null

  return (
    <main className="page report-page">
      <PageHeader
        title="付款對象年度彙總"
        backTo="/money"
        actions={
          <button type="button" className="button button--secondary button--small" onClick={() => window.print()} disabled={!shown}>
            列印／存 PDF
          </button>
        }
      />
      <div className="stack no-print">
        <label className="field">
          <span>年度</span>
          <select className="input" value={year} onChange={(e) => setSearchParams({ year: e.target.value }, { replace: true })}>
            {!options.includes(year) && <option value={year}>{year} 年</option>}
            {options.map((option) => (
              <option key={option} value={option}>
                {option} 年
              </option>
            ))}
          </select>
        </label>
        <p className="hint">每位師傅與廠商今年付了多少、幾筆，方便準備扣繳憑單和二代健保資料。</p>
      </div>
      <ErrorText message={error} />
      {shown && <PayeeBody payees={shown} />}
    </main>
  )
}

export default PayeeAnnualPage
