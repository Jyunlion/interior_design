import { useState, type FormEvent } from 'react'
import type { CrewStatementReplyStatus, CrewStatementShare } from '../../api/types.ts'
import { crewClaimsTotal } from '../../lib/crewClaims.ts'
import { replyTotals } from '../../lib/crewStatementReply.ts'
import { unbrokenMoney, formatShortDateTime } from '../../lib/format.ts'
import { maxSignerNameLength } from '../../lib/signerName.ts'
import { seenContent, useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import { crewShareApi } from '../../api/crewShare.ts'
import { errorMessage } from '../../api/request.ts'

const maxNoteLength = 300

type Props = {
  token: string
  view: CrewStatementShare
  onUpdated: (view: CrewStatementShare) => void
}

function CrewStatementReply({ token, view, onUpdated }: Props) {
  const latest = view.latestReply
  const reloadWhenChanged = useReloadWhenChanged()
  const [status, setStatus] = useState<CrewStatementReplyStatus | null>(null)
  const [note, setNote] = useState('')
  const [name, setName] = useState(latest?.by || view.statement.crewName)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [changing, setChanging] = useState(false)
  const waiting = view.statement.claims.filter((claim) => claim.status === 'pending')
  const answered = latest !== null && latest.paidTotal === view.statement.paidTotal && latest.unpaidTotal === view.statement.unpaidTotal && !changing

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (status === 'question' && !note.trim()) {
      setError('請寫哪裡有疑問')
      return
    }
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      onUpdated(await crewShareApi.replyCrewStatement(token, { status: status ?? 'ok', note: status === 'question' ? note.trim() : '', name: name.trim(), seen: seenContent(view.statement.fingerprint) }))
      setStatus(null)
      setNote('')
      setError('')
      setChanging(false)
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? '' : errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stack no-print" aria-label="回覆對帳">
      {latest && (
        <div className={latest.status === 'ok' ? 'notice stack' : 'notice notice--warning stack'} role="status">
          <p>
            {latest.by} {formatShortDateTime(latest.repliedAt)} 回覆：<strong>{latest.status === 'ok' ? '對帳無誤' : '有疑問'}</strong>
          </p>
          {latest.status === 'question' && <p className="pre-wrap">{latest.note}</p>}
          <p className="muted">{replyTotals(latest)}</p>
        </div>
      )}
      {status === null && answered ? (
        <button type="button" className="button button--quiet" onClick={() => setChanging(true)}>
          修改回覆
        </button>
      ) : status === null ? (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary button--large" onClick={() => setStatus('question')}>
            有疑問
          </button>
          <button type="button" className={`button ${waiting.length > 0 ? 'button--secondary' : 'button--primary'} button--large`} onClick={() => setStatus('ok')}>
            對帳無誤
          </button>
        </div>
      ) : (
        <form className="stack card" onSubmit={handleSubmit} aria-label={status === 'ok' ? '回覆對帳無誤' : '回覆有疑問'}>
          <h2>{status === 'ok' ? '對帳無誤' : '哪裡有疑問？'}</h2>
          {status === 'ok' ? (
            <p className="hint">
              確認目前已付 {unbrokenMoney(view.statement.paidTotal)}、未付 {unbrokenMoney(view.statement.unpaidTotal)} 沒問題，設計師會收到通知。{waiting.length > 0 && `核對中的 ${unbrokenMoney(crewClaimsTotal(waiting))} 不算在內。`}
            </p>
          ) : (
            <textarea
              className="input"
              rows={3}
              maxLength={maxNoteLength}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="疑問說明"
              placeholder="例：林宅 11/25 尾款應該是 15,000"
            />
          )}
          <label className="field">
            <span>您的姓名</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
          </label>
          <ErrorText message={error} />
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setStatus(null)}>
              取消
            </button>
            <button type="submit" className="button button--primary" disabled={busy}>
              {status === 'ok' ? '送出對帳無誤' : '送出疑問'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

export default CrewStatementReply
