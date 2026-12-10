import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { ReceivablesOverview } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import { formatDate } from '../lib/format.ts'

function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))} 月`
}

function Figures({ overview }: { overview: ReceivablesOverview }) {
  return (
    <section className="figures" aria-label="收款總覽">
      <div className="figure">
        <span className="figure__label">{monthLabel(overview.month)}已收</span>
        <Money className="figure__value" amount={overview.collectedThisMonth} />
        <span className="muted">上個月 <Money amount={overview.collectedLastMonth} /></span>
      </div>
      <div className="figure">
        <span className="figure__label">已請款未收</span>
        <Money className="figure__value" amount={overview.outstanding} />
        {overview.overdue > 0 ? (
          <span className="text-danger">
            逾期 <Money amount={overview.overdue} />
          </span>
        ) : (
          <span className="muted">沒有逾期</span>
        )}
      </div>
      <div className="figure figure--wide">
        <span className="figure__label">合約還沒請款</span>
        <Money className="figure__value" amount={overview.unbilled} />
        <span className="muted">進行中案件的合約金額（含已同意的追加減）扣掉已請款的部分</span>
      </div>
    </section>
  )
}

function ReceivablesPage() {
  const [overview, setOverview] = useState<ReceivablesOverview | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .receivables()
      .then(setOverview)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  return (
    <main className="page page--with-bar">
      <PageHeader title="收款" />
      <ErrorText message={error} />
      {overview && (
        <>
          <Figures overview={overview} />
          <section className="stack" aria-label="待收款">
            <h2 className="section-title">
              待收款 <span className="muted">請款越久越上面</span>
            </h2>
            {overview.receivables.length === 0 ? (
              <p className="empty">目前沒有已請款未收的款項。</p>
            ) : (
              <ul className="group">
                {overview.receivables.map((r) => (
                  <li key={r.milestoneId}>
                    <Link className="group__link" to={`/cases/${r.caseId}?tab=payments`}>
                      <span className="group__main">
                        <span className="group__title">
                          {r.caseName}・{r.name}
                        </span>
                        <span className="row">
                          <StatusBadge status={r.status} />
                          <span className="muted">
                            {formatDate(r.requestedAt)} 請款，已 {r.daysOutstanding} 天
                          </span>
                        </span>
                      </span>
                      <Money amount={r.amount} />
                      <span className="chevron" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="stack" aria-label="本月已收">
            <h2 className="section-title">{monthLabel(overview.month)}已收</h2>
            {overview.collections.length === 0 ? (
              <p className="empty">這個月還沒有記錄收款。</p>
            ) : (
              <ul className="group">
                {overview.collections.map((c) => (
                  <li key={c.milestoneId}>
                    <Link className="group__link" to={`/cases/${c.caseId}?tab=payments`}>
                      <span className="group__main">
                        <span className="group__title">
                          {c.caseName}・{c.name}
                        </span>
                        <span className="muted">{formatDate(c.paidAt)} 收款</span>
                      </span>
                      <Money amount={c.paidAmount} />
                      <span className="chevron" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default ReceivablesPage
