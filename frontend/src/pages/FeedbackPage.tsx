import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { StudioFeedback } from '../api/types.ts'
import { ConsentBadges } from '../components/case/CaseFeedback.tsx'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { averageRating, stars } from '../lib/clientFeedback.ts'
import { formatDate } from '../lib/format.ts'
import { casesApi } from '../api/cases.ts'
import { errorMessage } from '../api/request.ts'

function FeedbackPage() {
  const [list, setList] = useState<StudioFeedback[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    casesApi
      .listFeedback()
      .then(setList)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  return (
    <main className="page page--with-bar">
      <PageHeader title="業主回饋" backTo="/" />
      <ErrorText message={error} />
      {list === null && !error && <p className="muted">載入中…</p>}
      {list?.length === 0 && <p className="empty">還沒有業主回饋。案件驗收後，在案件「驗收」分頁用 LINE 請業主留回饋。</p>}
      {list && list.length > 0 && (
        <>
          <p className="feedback-summary">
            <span className="feedback-stars">{stars(Number(averageRating(list.map((item) => item.rating))))}</span> 平均{' '}
            <strong>{averageRating(list.map((item) => item.rating))}</strong> 星・共 {list.length} 則
          </p>
          <ul className="group" aria-label="業主回饋">
            {list.map((item) => (
              <li key={item.id}>
                <Link className="group__link" to={`/cases/${item.caseId}?tab=punch`}>
                  <span className="group__main stack">
                    <span className="row">
                      <span className="group__title">
                        {item.caseName}
                        {item.caseArchived && <span className="muted">（已封存）</span>}
                      </span>
                      <span className="feedback-stars" role="img" aria-label={`${item.rating} 星`}>
                        {stars(item.rating)}
                      </span>
                    </span>
                    {item.comment && <span className="pre-wrap">{item.comment}</span>}
                    <span className="muted">
                      {item.displayName || '未填稱呼'}・{formatDate(item.submittedAt)}
                    </span>
                    <ConsentBadges feedback={item} />
                  </span>
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default FeedbackPage
