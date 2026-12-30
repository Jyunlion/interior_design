import { useState } from 'react'
import { Link } from 'react-router'
import { ledgerExportUrl } from '../../api/exportUrls.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { dueMoneyTools, moneyToolGroups } from '../../lib/moneyTools.ts'
import { monthChoices } from '../../lib/reportPeriods.ts'
import MoneyFold from '../MoneyFold.tsx'
import PeriodStepper from '../PeriodStepper.tsx'

type Props = { currentMonth: string; issuesInvoices: boolean }

function Chevron() {
  return (
    <span className="chevron" aria-hidden="true">
      ›
    </span>
  )
}

function MoneyTools({ currentMonth, issuesInvoices }: Props) {
  const [month, setMonth] = useState(currentMonth)
  const today = todayInTaipei()

  return (
    <section className="stack" aria-label="帳務工具">
      <h2 className="section-title">帳務工具</h2>
      <nav className="money-tools" aria-label="帳務工具">
        {dueMoneyTools(today, issuesInvoices).map(({ to, title, deadline }) => (
          <Link key={to} className="money-tools__due" to={to}>
            <span className="money-tools__name">{title}</span>
            {deadline && <span className="money-tools__deadline">{deadline}</span>}
            <Chevron />
          </Link>
        ))}
        {moneyToolGroups(issuesInvoices).map(({ title: group, tools }) => (
          <div key={group} className="money-tools__group" role="group" aria-label={group}>
            <h3 className="money-tools__title">{group}</h3>
            {tools.map(({ to, title }) => (
              <Link key={to} className="money-tools__link" to={to}>
                <span className="money-tools__name">{title}</span>
                <Chevron />
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <MoneyFold title="匯出給會計">
        <PeriodStepper label="月份" unit="個月" value={month} newestFirst={monthChoices(currentMonth, month)} onChange={setMonth} />
        <a className="button button--secondary" href={ledgerExportUrl(month)} download>
          下載收支 CSV
        </a>
        <Link className="button button--secondary" to={`/money/report?month=${month}`}>
          看月報（可列印／存 PDF）
        </Link>
        <p className="hint">CSV 含還沒付的支出。</p>
      </MoneyFold>
    </section>
  )
}

export default MoneyTools
