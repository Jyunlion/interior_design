import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { StudioFeedback } from '../api/types.ts'
import { ConsentBadges } from '../components/case/CaseFeedback.tsx'
import AppNav from '../components/AppNav.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { averageRating, stars } from '../lib/clientFeedback.ts'
import { caseFeedbackAnchor } from '../lib/casePlaces.ts'
import { formatDate } from '../lib/format.ts'
import { listRealCases } from '../lib/realCases.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { casesApi } from '../api/cases.ts'
import { errorMessage } from '../api/request.ts'

const mostAsked = 3

const sampleFeedback: SketchRow[] = [
  { name: '★★★★★', detail: '收尾很乾淨，每天都有照片可以看', end: '林小姐' },
  { name: '★★★★☆', detail: '預算說到做到', end: '王先生' },
]

function NoFeedback() {
  const cases = useLoaded('feedback-cases', listRealCases)
  const accepted = (cases.value ?? []).filter(({ acceptedAt }) => acceptedAt).sort((a, b) => String(b.acceptedAt).localeCompare(String(a.acceptedAt)))
  const ask = accepted.length > 0 && (
    <ul className="group" aria-label="驗收過的案件">
      {accepted.slice(0, mostAsked).map(({ id, name }) => (
        <li key={id}>
          <Link className="group__link" to={`/cases/${id}?tab=punch#${caseFeedbackAnchor}`}>
            <span className="group__title">請「{name}」的業主留回饋</span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
  return <EmptySketch title={ask ? '還沒有業主回饋' : '還沒有業主回饋，案件驗收後可以請業主留'} rows={sampleFeedback} action={ask} />
}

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
      {list?.length === 0 && <NoFeedback />}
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
