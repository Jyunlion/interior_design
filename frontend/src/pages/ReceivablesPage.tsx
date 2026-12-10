import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { ReceivablesOverview } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import { grossMargin } from '../lib/expenses.ts'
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
      <div className="figure">
        <span className="figure__label">{monthLabel(overview.month)}支出</span>
        <Money className="figure__value" amount={overview.spentThisMonth} />
        <span className="muted">上個月 <Money amount={overview.spentLastMonth} /></span>
      </div>
      <div className="figure">
        <span className="figure__label">{monthLabel(overview.month)}淨收</span>
        <Money className="figure__value" amount={overview.collectedThisMonth - overview.spentThisMonth} />
        <span className="muted">已收扣掉支出</span>
      </div>
      <div className="figure figure--wide">
        <span className="figure__label">應付還沒付</span>
        <Money className="figure__value" amount={overview.payables.reduce((sum, p) => sum + p.amount, 0)} />
        <span className="muted">{overview.payables.length > 0 ? `${overview.payables.length} 筆工班或材料款` : '沒有未付的款項'}</span>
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
      <PageHeader title="收支" />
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
          {overview.payables.length > 0 && (
            <section className="stack" aria-label="應付款">
              <h2 className="section-title">
                應付款 <span className="muted">記帳越早越上面</span>
              </h2>
              <ul className="group">
                {overview.payables.map((p) => (
                  <li key={p.expenseId}>
                    <Link className="group__link" to={`/cases/${p.caseId}?tab=expenses`}>
                      <span className="group__main">
                        <span className="group__title">{[p.payee, p.trade].filter(Boolean).join('・')}</span>
                        <span className="muted">
                          {p.caseName}，{formatDate(p.spentOn)}
                        </span>
                      </span>
                      <Money amount={p.amount} />
                      <span className="chevron" aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {overview.margins.length > 0 && (
            <section className="stack" aria-label="各案毛利">
              <h2 className="section-title">
                各案毛利 <span className="muted">合約扣掉已記的支出</span>
              </h2>
              <ul className="group">
                {overview.margins.map((m) => {
                  const margin = grossMargin(m.contractTotal, m.expenseTotal)
                  return (
                    <li key={m.caseId}>
                      <Link className="group__link" to={`/cases/${m.caseId}?tab=expenses`}>
                        <span className="group__main">
                          <span className="group__title">{m.caseName}</span>
                          <span className="muted">
                            支出 <Money amount={m.expenseTotal} />
                            {margin.percent !== null && `，毛利率 ${margin.percent}%`}
                          </span>
                        </span>
                        <Money amount={margin.amount} />
                        <span className="chevron" aria-hidden="true">
                          ›
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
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
