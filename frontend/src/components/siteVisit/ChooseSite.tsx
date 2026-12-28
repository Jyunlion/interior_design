import { useState } from 'react'
import { Link } from 'react-router'
import { siteVisitPath } from '../../lib/siteVisitPath.ts'
import { useQuickCases } from '../../lib/useQuickCases.ts'
import AppNav from '../AppNav.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import MoreRows from '../MoreRows.tsx'
import PageHeader from '../PageHeader.tsx'

const othersAtFirst = 6

function ChooseSite({ title }: { title: string }) {
  const { cases, phase, reload } = useQuickCases()
  const [all, setAll] = useState(false)
  const first = cases.slice(0, Math.max(othersAtFirst, cases.filter(({ today }) => today !== '').length))
  return (
    <main className="page page--with-bar">
      <PageHeader title={title} backTo="/" />
      {phase === 'loading' && <p className="muted">載入中…</p>}
      {phase === 'failed' && <LoadRetryNotice text="案件讀不到。" onRetry={reload} />}
      {phase === 'ready' && cases.length === 0 && <p className="empty">還沒有案件。</p>}
      {cases.length > 0 && (
        <>
          <h2 className="section-title">要去哪一案</h2>
          <ul className="group visit-cases">
            {(all ? cases : first).map(({ id, name, today }) => (
              <li key={id}>
                <Link className="group__link" to={siteVisitPath(id)}>
                  <span className="group__main">
                    <span className="group__title">{name}</span>
                    {today && <span className="muted">{today}</span>}
                  </span>
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
              </li>
            ))}
            <MoreRows hidden={cases.length - first.length} open={all} onToggle={() => setAll(!all)} unit="案" />
          </ul>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default ChooseSite
