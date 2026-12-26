import { useState, type FormEvent } from 'react'
import type { Case, CaseDocument, DrawingReview, DrawingReviewItem } from '../../api/types.ts'
import { taipeiDay } from '../../lib/dateText.ts'
import { groupReviewItems, reviewClientMessage, reviewCrewMessage, reviewKindLabel } from '../../lib/drawingReviews.ts'
import { formatNearDate } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { designApi } from '../../api/design.ts'
import { ApiError, errorMessage } from '../../api/request.ts'

const disconnectedMessage = '連線中斷了，AI 可能還在檢查。先不要重送，過 1～2 分鐘重新整理這一頁看結果'

type Props = {
  caseData: Case
  document: CaseDocument
  review?: DrawingReview
  onReviewed: (review: DrawingReview) => void
  onTodosAdded: () => void
}

function DrawingReviewPanel({ caseData, document, review, onReviewed, onTodosAdded }: Props) {
  const [asking, setAsking] = useState(false)
  const [fresh, setFresh] = useState(false)

  function finish(result: DrawingReview) {
    setAsking(false)
    setFresh(true)
    onReviewed(result)
  }

  if (asking) {
    return <ReviewForm document={document} previous={review} onCancel={() => setAsking(false)} onReviewed={finish} />
  }
  if (!review) {
    return (
      <button type="button" className="button button--secondary button--block" onClick={() => setAsking(true)}>
        AI 檢查這張圖
      </button>
    )
  }
  return (
    <details className="drawing-review" open={fresh || undefined}>
      <summary>
        AI 檢查結果（{review.items.length} 項）<span className="muted">{formatNearDate(taipeiDay(review.createdAt))}</span>
      </summary>
      <ReviewResult key={review.createdAt} caseData={caseData} review={review} onReviewed={onReviewed} onTodosAdded={onTodosAdded} />
      <button type="button" className="button button--quiet button--small" onClick={() => setAsking(true)}>
        重新檢查
      </button>
    </details>
  )
}

type FormProps = {
  document: CaseDocument
  previous?: DrawingReview
  onCancel: () => void
  onReviewed: (review: DrawingReview) => void
}

function ReviewForm({ document, previous, onCancel, onReviewed }: FormProps) {
  const [focus, setFocus] = useState(previous?.focus ?? '')
  const { form } = useKeepTyping({ value: focus, what: '想請 AI 特別看什麼' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onReviewed(await designApi.reviewDrawing(document.id, { focus: focus.trim() }))
    } catch (failure) {
      setError(failure instanceof ApiError && failure.code === 'network' ? disconnectedMessage : errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form ref={form} className="drawing-review stack" onSubmit={handleSubmit}>
      <p className="notice notice--warning">圖上如果印了業主姓名、電話或地址，請先遮掉再上傳新版本。這張圖會傳給 Claude（Anthropic 的 AI）分析。</p>
      <p className="muted">一起送出：需求調查與案件備註、報價與已簽變更單的項目名稱和數量、業主自備品、現場丈量。不送金額，備註裡的業主姓名、電話、地址會先遮掉。</p>
      <label className="field">
        <span>想特別看什麼（選填）</span>
        <textarea className="input" rows={2} maxLength={200} placeholder="例：收納夠不夠、長輩動線" value={focus} disabled={busy} onChange={(e) => setFocus(e.target.value)} />
      </label>
      {previous && <p className="muted">重新檢查會取代上次的結果，已加入的待辦會留著。</p>}
      <ErrorText message={error} reveal />
      {busy && (
        <p className="notice" role="status">
          AI 正在看圖，大約 1～2 分鐘，請先停在這一頁。中途離開的話，過幾分鐘再回來看有沒有結果。
        </p>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel} disabled={busy}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? '檢查中…' : '送出檢查'}
        </button>
      </div>
    </form>
  )
}

type ResultProps = {
  caseData: Case
  review: DrawingReview
  onReviewed: (review: DrawingReview) => void
  onTodosAdded: () => void
}

function ReviewResult({ caseData, review, onReviewed, onTodosAdded }: ResultProps) {
  const [selected, setSelected] = useState<number[]>([])
  const [sharing, setSharing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const picked = review.items.filter((item) => selected.includes(item.id))
  const newTodos = picked.filter((item) => item.todoId === null)
  const forClient = picked.filter((item) => item.audience === 'client')
  const forCrew = picked.filter((item) => item.audience === 'crew')
  const canShare = forClient.length + forCrew.length > 0

  function toggle(item: DrawingReviewItem, checked: boolean) {
    setNotice('')
    setSelected(checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))
  }

  async function addTodos() {
    setBusy(true)
    try {
      onReviewed(await designApi.addDrawingReviewTodos(review.documentId, { itemIds: newTodos.map((item) => item.id) }))
      setNotice(`已加入 ${newTodos.length} 項待辦，在案件頁上方的「待辦」`)
      setError('')
      onTodosAdded()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  return (
    <div className="stack">
      <p>{review.summary}</p>
      <p className="muted">AI 可能看錯或漏看，請對照圖面再決定。尺寸請以現場丈量為準，結構、消防與法規請找專業人員確認。</p>
      {review.items.length === 0 && <p>這次沒有列出要改善或確認的事。</p>}
      {groupReviewItems(review.items).map((group) => (
        <section key={group.key} aria-label={group.label}>
          <h3 className="drawing-review__heading">
            {group.label} <span className="muted">{group.items.length} 項</span>
          </h3>
          <ul className="drawing-review__items">
            {group.items.map((item) => (
              <li key={item.id}>
                <label className="checkbox drawing-review__item">
                  <input type="checkbox" checked={selected.includes(item.id)} onChange={(e) => toggle(item, e.target.checked)} />
                  <span>
                    <span className="drawing-review__title">{item.title}</span>
                    <span className="muted">
                      {[reviewKindLabel(item), item.area].filter(Boolean).join('・')}
                      {item.todoId !== null && '・已加入待辦'}
                    </span>
                    {item.reason && <span className="drawing-review__reason">{item.reason}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <ErrorText message={error} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {review.items.length > 0 && picked.length === 0 && !notice && <p className="muted">勾選後可以加入待辦或整理成 LINE 文字。</p>}
      {picked.length > 0 && (
        <div className="button-row button-row--split">
          <button type="button" className="button button--primary" disabled={busy || newTodos.length === 0} onClick={addTodos}>
            加入待辦（{newTodos.length}）
          </button>
          {canShare && !sharing && (
            <button type="button" className="button button--secondary" onClick={() => setSharing(true)}>
              產生 LINE 文字
            </button>
          )}
        </div>
      )}
      {sharing && forClient.length > 0 && <ShareActions reveal title={`傳給業主（${forClient.length} 項）`} lineLabel="LINE 問業主" message={reviewClientMessage(caseData, forClient)} />}
      {sharing && forCrew.length > 0 && <ShareActions reveal={forClient.length === 0} title={`傳給師傅（${forCrew.length} 項）`} lineLabel="LINE 問師傅" message={reviewCrewMessage(caseData, forCrew)} />}
    </div>
  )
}

export default DrawingReviewPanel
