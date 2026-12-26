import { useState, type FormEvent } from 'react'
import type { ClientFeedbackInput, ShareFeedback } from '../../api/types.ts'
import {
  clientFeedbackAnchor,
  consentText,
  editableUntilText,
  emptyFeedback,
  feedbackRatings,
  maxFeedbackComment,
  maxFeedbackName,
  ratingText,
  stars,
} from '../../lib/clientFeedback.ts'
import ErrorText from '../ErrorText.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { errorMessage } from '../../api/request.ts'

type Props = UpdateProps & { feedback: ShareFeedback | null | undefined }

function inputOf(feedback: ShareFeedback): ClientFeedbackInput {
  const { rating, comment, displayName, consentPhotos, consentQuote } = feedback
  return { rating, comment, displayName, consentPhotos, consentQuote }
}

function StarPicker({ rating, onChange }: { rating: number; onChange: (rating: number) => void }) {
  return (
    <div className="star-picker" role="group" aria-label="滿意度">
      {feedbackRatings.map((value) => (
        <button
          key={value}
          type="button"
          className={`star-picker__star${value <= rating ? ' star-picker__star--on' : ''}`}
          aria-label={`${value} 星`}
          aria-pressed={value === rating}
          onClick={() => onChange(value)}
        >
          {value <= rating ? '★' : '☆'}
        </button>
      ))}
    </div>
  )
}

function FeedbackForm({ token, initial, submitLabel, onUpdated, onCancel }: UpdateProps & { initial: ClientFeedbackInput; submitLabel: string; onCancel?: () => void }) {
  const [input, setInput] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      onUpdated(await shareApi.submitFeedback(token, { ...input, comment: input.comment.trim(), displayName: input.displayName.trim() }))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <StarPicker rating={input.rating} onChange={(rating) => setInput({ ...input, rating })} />
      <p className={input.rating ? '' : 'muted'}>{input.rating ? ratingText(input.rating) : '點星星評分（必填）'}</p>
      <label className="field">
        <span>想對我們說的話（選填）</span>
        <textarea
          className="input"
          rows={4}
          maxLength={maxFeedbackComment}
          placeholder="例：工班很準時，收尾很乾淨"
          value={input.comment}
          onChange={(event) => setInput({ ...input, comment: event.target.value })}
        />
      </label>
      <p className="hint">
        {input.comment.length}／{maxFeedbackComment} 字
      </p>
      <label className="field">
        <span>引用時怎麼稱呼您（選填）</span>
        <input
          className="input"
          maxLength={maxFeedbackName}
          placeholder="例：王小姐、信義區陳先生"
          value={input.displayName}
          onChange={(event) => setInput({ ...input, displayName: event.target.value })}
        />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={input.consentPhotos} onChange={(event) => setInput({ ...input, consentPhotos: event.target.checked })} />
        <span>同意設計師公開完工照片與前後對照照片（不含地址與姓名）作為作品</span>
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={input.consentQuote} onChange={(event) => setInput({ ...input, consentQuote: event.target.checked })} />
        <span>同意引用我的回饋文字</span>
      </label>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button type="submit" className="button button--primary button--block" disabled={busy || input.rating < 1}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

function SubmittedFeedback({ feedback, onEdit }: { feedback: ShareFeedback; onEdit: () => void }) {
  const until = editableUntilText(feedback.editableUntil)
  return (
    <div className="stack">
      <p className="feedback-stars">
        <span role="img" aria-label={`${feedback.rating} 星`}>
          {stars(feedback.rating)}
        </span>{' '}
        <span className="muted">{ratingText(feedback.rating)}</span>
      </p>
      {feedback.comment && <p className="pre-wrap">{feedback.comment}</p>}
      {feedback.displayName && <p className="muted">稱呼：{feedback.displayName}</p>}
      <p className="muted">
        公開作品照片：{consentText(feedback.consentPhotos)}・引用回饋文字：{consentText(feedback.consentQuote)}
      </p>
      {feedback.editable ? (
        <>
          <p className="hint">可修改到 {until}</p>
          <button type="button" className="button button--secondary" onClick={onEdit}>
            修改回饋
          </button>
        </>
      ) : (
        <p className="hint">已超過修改期限，想更改請直接跟設計師說。</p>
      )}
    </div>
  )
}

function ClientFeedbackCard({ token, feedback, onUpdated }: Props) {
  const [editing, setEditing] = useState(false)
  if (!feedback) {
    return null
  }
  const updated = (view: Parameters<Props['onUpdated']>[0]) => {
    setEditing(false)
    onUpdated(view)
  }
  return (
    <ShareFold id={clientFeedbackAnchor} title="完工回饋" meta={feedback.submitted ? ratingText(feedback.rating) : '還沒留'} className="client-feedback">
      {!feedback.submitted && (
        <>
          <p className="muted">謝謝您完成驗收！請留下評分和想說的話。</p>
          <FeedbackForm token={token} initial={emptyFeedback} submitLabel="送出回饋" onUpdated={updated} />
        </>
      )}
      {feedback.submitted && editing && feedback.editable && (
        <FeedbackForm token={token} initial={inputOf(feedback)} submitLabel="儲存修改" onUpdated={updated} onCancel={() => setEditing(false)} />
      )}
      {feedback.submitted && !(editing && feedback.editable) && (
        <>
          <p className="notice">謝謝您的回饋！</p>
          <SubmittedFeedback feedback={feedback} onEdit={() => setEditing(true)} />
        </>
      )}
    </ShareFold>
  )
}

export default ClientFeedbackCard
