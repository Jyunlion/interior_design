import { useState } from 'react'
import { Link } from 'react-router'
import { todayInTaipei } from '../../lib/format.ts'
import { defaultYearEndYear, showYearEndEntry } from '../../lib/yearEndCheck.ts'
import MoneyFold from '../MoneyFold.tsx'
import { ledgerExportUrl } from '../../api/exportUrls.ts'

type Props = { currentMonth: string; issuesInvoices: boolean }

const tools: { to: string; title: string; invoicesOnly?: boolean }[] = [
  { to: '/money/reconcile', title: '對帳' },
  { to: '/money/vendors', title: '材料行月結' },
  { to: '/money/cash-flow', title: '現金流' },
  { to: '/money/goal', title: '今年賺到哪了' },
  { to: '/money/studio-costs', title: '工作室開銷' },
  { to: '/money/report', title: '月報' },
  { to: '/money/year', title: '年度總表' },
  { to: '/money/tax', title: '營業稅', invoicesOnly: true },
  { to: '/money/payees', title: '付款對象' },
  { to: '/crews', title: '師傅通訊錄' },
]

function MoneyTools({ currentMonth, issuesInvoices }: Props) {
  const [month, setMonth] = useState(currentMonth)
  const valid = /^\d{4}-\d{2}$/.test(month)
  const year = defaultYearEndYear(todayInTaipei())

  return (
    <section className="stack" aria-label="帳務工具">
      <h2 className="section-title">帳務工具</h2>
      {showYearEndEntry(todayInTaipei()) && (
        <Link className="button" to={`/money/year-end?year=${year}`}>
          年底結帳檢查（{year}）
        </Link>
      )}
      <nav className="money-tools" aria-label="帳務工具">
        {tools
          .filter(({ invoicesOnly }) => issuesInvoices || !invoicesOnly)
          .map(({ to, title }) => (
            <Link key={to} className="money-tools__link" to={to}>
              {title}
            </Link>
          ))}
      </nav>
      <MoneyFold title="匯出給會計">
        <div className="grid-2">
          <label className="field">
            <span>月份</span>
            <input className="input" type="month" value={month} max={currentMonth} onChange={(e) => setMonth(e.target.value)} />
          </label>
          <a className={`button button--secondary ledger-export${valid ? '' : ' is-disabled'}`} href={valid ? ledgerExportUrl(month) : undefined} aria-disabled={!valid} download>
            下載收支 CSV
          </a>
        </div>
        <Link className={`button button--secondary${valid ? '' : ' is-disabled'}`} to={valid ? `/money/report?month=${month}` : '/money/report'}>
          看月報（可列印／存 PDF）
        </Link>
        <p className="hint">CSV 含還沒付的支出。</p>
      </MoneyFold>
    </section>
  )
}

export default MoneyTools
