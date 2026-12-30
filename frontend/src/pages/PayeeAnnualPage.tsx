import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { PayeeAnnual, PayeeAnnualRow } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PayeeReceipts from '../components/labor/PayeeReceipts.tsx'
import ReportAmount from '../components/ReportAmount.tsx'
import ReportStudioHeader from '../components/ReportStudioHeader.tsx'
import ReportYearSelect from '../components/ReportYearSelect.tsx'
import { defaultAnnualYear, isAnnualYear } from '../lib/annualSummary.ts'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { laborReceiptsOf } from '../lib/laborReceipts.ts'
import { tradesByPaid, tradesInShort } from '../lib/payeeTrades.ts'
import { useMoneyLoad } from '../lib/useMoneyLoad.ts'
import { usePrinting } from '../lib/usePrinting.ts'
import { reportsApi } from '../api/reports.ts'
import { payeeAnnualExportUrl } from '../api/exportUrls.ts'
import { errorMessage } from '../api/request.ts'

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

function ExpenseTable({ row, year, onChanged }: { row: PayeeAnnualRow; year: string; onChanged: () => void }) {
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
                <ReportAmount value={expense.amount} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <PayeeReceipts row={row} from={`/money/payees?${new URLSearchParams({ year, payee: row.key })}`} onChanged={onChanged} />
      {row.crewId > 0 && (
        <Link className="button button--secondary button--small no-print" to={`/crews/${row.crewId}`}>
          看師傅資料
        </Link>
      )}
    </div>
  )
}

type PayeeItemProps = { row: PayeeAnnualRow; year: string; open: boolean; arrived: boolean; onToggle: () => void; onChanged: () => void }

function PayeeItem({ row, year, open, arrived, onToggle, onChanged }: PayeeItemProps) {
  const item = useRef<HTMLLIElement>(null)
  const unsigned = laborReceiptsOf(row.expenses).made.filter(({ returned }) => !returned).length
  const printing = usePrinting()
  const trades = tradesByPaid(row)
  const details = [open || printing ? trades.join('、') : tradesInShort(trades), row.aliases.length > 0 && `也記作 ${row.aliases.join('、')}`].filter(Boolean).join('・')
  useEffect(() => {
    if (arrived) {
      item.current?.scrollIntoView?.({ block: 'start' })
    }
  }, [arrived])

  return (
    <li ref={item} className="payee-annual">
      <button type="button" className="list__button" aria-expanded={open} onClick={onToggle}>
        <span className="group__main">
          <span className="payee-annual__line">
            <span className="group__title">{row.name}</span>
            <span className="payee-annual__paid">
              <span className="muted">{row.count} 筆</span>
              <Money amount={row.paid} />
            </span>
          </span>
          <span className="payee-annual__line">
            <span className="muted">{details}</span>
            {row.largeCount > 0 && (
              <span className="badge">
                <span className="visually-hidden">單筆</span>超過 2 萬 ×{row.largeCount}
              </span>
            )}
          </span>
          {(unsigned > 0 || row.advance > 0) && (
            <span className="payee-annual__line">
              <span>{unsigned > 0 && <span className="badge badge--attention no-print">{unsigned} 張勞報單還沒簽回</span>}</span>
              {row.advance > 0 && (
                <span className="muted">
                  其中代墊 <Money amount={row.advance} />
                </span>
              )}
            </span>
          )}
        </span>
      </button>
      {open && <ExpenseTable row={row} year={year} onChanged={onChanged} />}
    </li>
  )
}

type LoadedProps = { payees: PayeeAnnual; onChanged: () => void }

function PayeeList({ payees, onChanged }: LoadedProps) {
  const [searchParams] = useSearchParams()
  const [arrivedAt] = useState(searchParams.get('payee') ?? '')
  const [openKey, setOpenKey] = useState(arrivedAt)
  if (payees.payees.length === 0) {
    return <p className="empty">這一年沒有已付支出。</p>
  }
  return (
    <ul className="group" aria-label="各付款對象">
      {payees.payees.map((row) => (
        <PayeeItem key={row.key} row={row} year={payees.year} arrived={arrivedAt === row.key} onChanged={onChanged} open={openKey === row.key} onToggle={() => setOpenKey(openKey === row.key ? '' : row.key)} />
      ))}
    </ul>
  )
}

function PayeeBody({ payees, onChanged }: LoadedProps) {
  return (
    <article className="report">
      <header className="report__head">
        <ReportStudioHeader studio={payees.studio} />
        <h1 className="report__title">{payees.year} 年度付款對象彙總</h1>
        <p className="muted">
          期間 {formatDate(payees.from)}–{formatDate(payees.asOf)}
          ，只算已付，依付款日
        </p>
      </header>
      <Totals payees={payees} />
      <p className="notice">僅供準備扣繳憑單參考，所得類別與扣繳請洽記帳士。</p>
      <section className="report-section" aria-label="各付款對象">
        <h2 className="section-title">各付款對象</h2>
        <PayeeList payees={payees} onChanged={onChanged} />
        <p className="hint no-print">同一位師傅被分成兩列時，到師傅頁加上別名即可合併。</p>
      </section>
      <a className="button button--secondary no-print" href={payeeAnnualExportUrl(payees.year)} download>
        下載付款對象 CSV
      </a>
    </article>
  )
}

function PayeeAnnualPage() {
  const [searchParams] = useSearchParams()
  const today = todayInTaipei()
  const requested = searchParams.get('year') ?? ''
  const year = isAnnualYear(requested, today) ? requested : defaultAnnualYear(today)
  const [payees, setPayees] = useState<PayeeAnnual | null>(null)
  const [error, setError] = useState('')

  const { load } = useMoneyLoad(
    year,
    () => reportsApi.payeeAnnual(year),
    (loaded) => {
      setPayees(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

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
      <ReportYearSelect year={year} today={today} />
      <ErrorText message={error} />
      {shown && <PayeeBody payees={shown} onChanged={() => void load()} />}
    </main>
  )
}

export default PayeeAnnualPage
