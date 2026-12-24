import { useState } from 'react'
import { Link } from 'react-router'
import type { CaseMargin } from '../api/types.ts'
import { caseMarginPath, marginRow } from '../lib/expenses.ts'
import { foldRows } from '../lib/foldRows.ts'
import Money from './Money.tsx'
import MoreRows from './MoreRows.tsx'

const marginsShown = 5

function CaseMargins({ margins }: { margins: CaseMargin[] }) {
  const [open, setOpen] = useState(false)
  const { first, hidden } = foldRows(margins, marginsShown)
  return (
    <section className="stack" aria-label="各案毛利">
      <h2 className="section-title">各案毛利</h2>
      <ul className="group">
        {(open ? margins : first).map((margin) => {
          const { note, figure } = marginRow(margin)
          return (
            <li key={margin.caseId}>
              <Link className="group__link" to={caseMarginPath(margin.caseId, margin.completed)}>
                <span className="group__main">
                  <span className="group__title">{margin.caseName}</span>
                  <span className="muted">{note}</span>
                </span>
                <span className="group__aside">
                  {figure ? <Money amount={figure.amount} /> : <span className="muted">還算不出來</span>}
                  {figure?.percent !== undefined && figure?.percent !== null && (
                    <span className="muted">
                      {figure.atMost && '最多 '}
                      {figure.percent}%
                    </span>
                  )}
                </span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          )
        })}
        <MoreRows hidden={hidden} open={open} onToggle={() => setOpen(!open)} unit="案" />
      </ul>
    </section>
  )
}

export default CaseMargins
