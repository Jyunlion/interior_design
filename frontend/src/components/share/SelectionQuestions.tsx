import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/request.ts'
import { shareApi } from '../../api/share.ts'
import type { ClientRequest, ShareQuestions } from '../../api/types.ts'
import { formatShortDate } from '../../lib/format.ts'
import { useSharedSendOnce } from '../../lib/sharedPage.ts'
import { useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import SignerNameField from './SignerNameField.tsx'

const maxQuestion = 500

export function QuestionList({ questions, titled = false }: { questions: ClientRequest[]; titled?: boolean }) {
  if (questions.length === 0) {
    return null
  }
  return (
    <ul className="selection-questions" aria-label="問過設計師的">
      {questions.map(({ id, location, requester, createdAt, description, status, reply }) => (
        <li key={id}>
          {titled && location && <strong>{location}</strong>}
          <span className="muted">
            {requester} {formatShortDate(createdAt)} 問
          </span>
          <span className="pre-wrap">{description}</span>
          {status === 'received' ? (
            <span className="muted">設計師已收到，回覆會寫在這裡。</span>
          ) : (
            <span className="selection-questions__reply pre-wrap">
              <strong>設計師回覆：</strong>
              {reply}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

type AskProps = { token: string; title: string; selectionId: number; onAsked: (questions?: ShareQuestions) => void }

function AskForm({ token, title, selectionId, onAsked, onClose }: AskProps & { onClose: () => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const signer = useSignerField()
  const sendOnce = useSharedSendOnce()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const [description, name] = [text.trim(), signer.name.trim()]
    if (!description || !name) {
      setError(description ? '請輸入您的姓名' : '請寫下想問的問題')
      return
    }
    setBusy(true)
    try {
      signer.remember(name)
      onAsked((await sendOnce((key) => shareApi.submitClientRequest(token, { location: '', description, name, photoIds: [], selectionId }, key))).questions)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="stack selection-ask no-print" aria-label={`先問設計師：${title}`} onSubmit={(event) => void submit(event)}>
      <label className="field">
        <span>想問什麼</span>
        <textarea className="input" rows={3} maxLength={maxQuestion} value={text} placeholder="例：這款好清嗎？會不會滑？" autoFocus onChange={(event) => setText(event.target.value)} />
      </label>
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? '送出中…' : '送出問題'}
        </button>
        <button type="button" className="button button--quiet" onClick={onClose}>
          取消
        </button>
      </div>
      <p className="hint">只是先問，不算選好。設計師的回覆會寫在這一項下面。</p>
    </form>
  )
}

function SelectionQuestions({ questions, canAsk, ...ask }: AskProps & { questions: ClientRequest[]; canAsk: boolean }) {
  const [asking, setAsking] = useState(false)
  const askLabel = questions.length > 0 ? '再問設計師' : '還沒決定？先問設計師'
  return (
    <>
      <QuestionList questions={questions} />
      {canAsk && !asking && (
        <button type="button" className="button button--quiet button--small no-print" aria-label={`${askLabel}：${ask.title}`} onClick={() => setAsking(true)}>
          {askLabel}
        </button>
      )}
      {canAsk && asking && <AskForm {...ask} onClose={() => setAsking(false)} />}
    </>
  )
}

export default SelectionQuestions
