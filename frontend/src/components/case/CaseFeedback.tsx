import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import type { Case, CaseFeedback as CaseFeedbackData, ClientFeedback } from '../../api/types.ts'
import { editableUntilText, feedbackRequestMessage, ratingText, stars } from '../../lib/clientFeedback.ts'
import { remindedOnText } from '../../lib/clientReminders.ts'
import { formatNearDate } from '../../lib/format.ts'
import { scrollBehavior } from '../../lib/reveal.ts'
import { lineShareUrl, shareUrl } from '../../lib/share.ts'
import { useLatestRequest } from '../../lib/useLatestRequest.ts'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { punchApi } from '../../api/punch.ts'
import { errorMessage } from '../../api/request.ts'
import { caseFeedbackAnchor } from '../../lib/casePlaces.ts'

type Props = { caseData: Case }

export function ConsentBadges({ feedback }: { feedback: Pick<ClientFeedback, 'consentPhotos' | 'consentQuote'> }) {
  return (
    <span className="feedback-badges">
      <span className={`badge ${feedback.consentPhotos ? 'badge--confirmed' : ''}`}>公開作品照片：{feedback.consentPhotos ? '同意' : '未同意'}</span>
      <span className={`badge ${feedback.consentQuote ? 'badge--confirmed' : ''}`}>引用回饋文字：{feedback.consentQuote ? '同意' : '未同意'}</span>
    </span>
  )
}

function FeedbackDetail({ feedback, editableUntil }: { feedback: ClientFeedback; editableUntil: string | null }) {
  const edited = feedback.updatedAt !== feedback.submittedAt
  return (
    <div className="stack">
      <p className="feedback-stars">
        <span role="img" aria-label={`${feedback.rating} 星`}>
          {stars(feedback.rating)}
        </span>{' '}
        <span className="muted">{ratingText(feedback.rating)}</span>
      </p>
      {feedback.comment ? <p className="pre-wrap">{feedback.comment}</p> : <p className="muted">沒有留文字</p>}
      <p className="muted">稱呼：{feedback.displayName || '未填稱呼'}</p>
      <ConsentBadges feedback={feedback} />
      <p className="hint">
        {formatNearDate(feedback.submittedAt)} 送出{edited && `，${formatNearDate(feedback.updatedAt)} 修改`}；業主可修改到 {editableUntilText(editableUntil)}，同意紀錄以最後一次為準。
      </p>
    </div>
  )
}

function CaseFeedback({ caseData }: Props) {
  const [data, setData] = useState<CaseFeedbackData | null>(null)
  const [error, setError] = useState('')
  const startRequest = useLatestRequest()
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${caseFeedbackAnchor}`
  const accepted = data?.accepted ?? false

  useEffect(() => {
    if (targeted && accepted) {
      section.current?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    }
  }, [targeted, accepted])

  const load = useCallback(() => {
    const isLatest = startRequest()
    casePageApi
      .caseFeedback(caseData.id)
      .then((result) => isLatest() && setData(result))
      .catch((failure) => isLatest() && setError(errorMessage(failure)))
  }, [caseData.id, startRequest])

  useEffect(load, [load, caseData.acceptedAt])

  async function prepareLink() {
    try {
      const { token } = await casePageApi.progressLink(caseData.id)
      setData((current) => current && { ...current, progressToken: token })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function recordReminder() {
    try {
      const reminder = await punchApi.recordFeedbackReminder(caseData.id)
      setData((current) => current && { ...current, lastRemindedAt: reminder.lastRemindedAt, remindCount: reminder.remindCount })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (!data?.accepted) {
    return <ErrorText message={error} />
  }
  return (
    <section ref={section} id={caseFeedbackAnchor} className="card stack" aria-labelledby="case-feedback-title">
      <div className="row">
        <h2 id="case-feedback-title" className="section-title">
          業主回饋
        </h2>
        <Link className="button button--quiet button--small" to="/feedback">
          全部回饋
        </Link>
      </div>
      {data.feedback ? (
        <FeedbackDetail feedback={data.feedback} editableUntil={data.editableUntil} />
      ) : (
        <>
          <p className="muted">業主還沒留回饋，驗收後可以請業主在進度連結評分。</p>
          <div className="button-row">
            {data.progressToken ? (
              <a
                className="button button--line button--small"
                href={lineShareUrl(feedbackRequestMessage(caseData, shareUrl(data.progressToken)))}
                target="_blank"
                rel="noreferrer"
                onClick={() => void recordReminder()}
              >
                LINE 請業主留回饋
              </a>
            ) : (
              <button type="button" className="button button--line button--small" onClick={() => void prepareLink()}>
                準備進度連結
              </button>
            )}
          </div>
          {data.lastRemindedAt && <p className="muted">{remindedOnText(data.lastRemindedAt, data.remindCount)}</p>}
        </>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default CaseFeedback
