import { useState } from 'react'
import { Link } from 'react-router'
import type { CaseMargin } from '../api/types.ts'
import { tradeName } from '../lib/caseProfit.ts'
import { caseMarginPath, expectedMargin, grossMargin, marginTitle, missingEstimateLabel, quotedMarginName, withPercent } from '../lib/expenses.ts'
import { foldRows } from '../lib/foldRows.ts'
import Money from './Money.tsx'
import MoreRows from './MoreRows.tsx'

const marginsShown = 3

function materialsPending({ materialTrades = [] }: CaseMargin): string {
  return materialTrades.length > 0 ? `${materialTrades.map(tradeName).join('、')}材料費還沒記齊，` : ''
}

function ExpectedCaseMargin({ margin: m }: { margin: CaseMargin }) {
  const expected = expectedMargin(m.contractTotal - (m.contractTax ?? 0), m.expectedCost, m.atMost ?? false)
  return (
    <>
      <span className="group__main">
        <span className="group__title">{m.caseName}</span>
        <span className="muted">{expected ? marginTitle('預估毛利', expected) : '預估毛利：還算不出來'}</span>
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
  const estimate = expectedMargin(revenue, m.estimatedCost, (m.missingCostItems ?? 0) > 0)
  return (
    <>
      <span className="group__main">
        <span className="group__title">{m.caseName}</span>
        <span className="muted">{withPercent('實際毛利', actual)}</span>
        <span className="muted">
          {estimate ? (
            <>
              {marginTitle(quotedMarginName, estimate)} <Money amount={estimate.amount} />
            </>
          ) : (
            `${quotedMarginName}：${missingEstimateLabel}`
          )}
          ，{materialsPending(m)}已記支出 <Money amount={m.expenseTotal} />
        </span>
        <span className="margin-variance-link">看各工種預估成本對照</span>
      </span>
      <Money amount={actual.amount} />
    </>
  )
}

function CaseMargins({ margins }: { margins: CaseMargin[] }) {
  const [open, setOpen] = useState(false)
  const { first, hidden } = foldRows(margins, marginsShown)
  return (
    <section className="stack" aria-label="各案毛利">
      <h2 className="section-title">
        各案毛利 <span className="muted">驗收前看預估，驗收後看實際</span>
      </h2>
      <ul className="group">
        {(open ? margins : first).map((m) => (
          <li key={m.caseId}>
            <Link className="group__link" to={caseMarginPath(m.caseId, m.completed)}>
              {m.completed ? <FinishedCaseMargin margin={m} /> : <ExpectedCaseMargin margin={m} />}
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
        <MoreRows hidden={hidden} open={open} onToggle={() => setOpen(!open)} />
      </ul>
    </section>
  )
}

export default CaseMargins
