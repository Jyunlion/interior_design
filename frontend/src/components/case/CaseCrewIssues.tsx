import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { CrewIssue } from '../../api/types.ts'
import { changeOrderOutcome, crewIssueBadge, crewIssueMessage, crewIssuesAnchor, maxCrewIssueReply, needsFollowUp } from '../../lib/crewIssues.ts'
import { lineSentLabel } from '../../lib/crewRequests.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { caseTodosAnchor } from '../../lib/todos.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import MoreRows from '../MoreRows.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'

type ReplyFormProps = { issue: CrewIssue; busy: boolean; onSubmit: (reply: string) => void; onCancel: () => void }

function ReplyForm({ issue, busy, onSubmit, onCancel }: ReplyFormProps) {
  const [reply, setReply] = useState(issue.reply)
  const field = useFieldError<'reply'>()
  const { form } = useKeepTyping<HTMLDivElement>({ value: reply, what: '給師傅的回覆' })

  function submit() {
    if (!reply.trim()) {
      field.fail('reply', '請寫給師傅的回覆')
      return
    }
    onSubmit(reply.trim())
  }

  return (
    <div ref={form} className="stack">
      <label className="field">
        <span>回覆師傅</span>
        <textarea
          {...field.control('reply')}
          className="input"
          rows={2}
          value={reply}
          maxLength={maxCrewIssueReply}
          onChange={(e) => {
            setReply(e.target.value)
            field.clear('reply')
          }}
          placeholder="例：水管往左移 10 公分，可以繼續做"
        />
      </label>
      <ErrorText id={field.errorId('reply')} message={field.message('reply')} />
      <div className="button-row">
        <button type="button" className="button button--primary button--small" disabled={busy} onClick={submit}>
          存回覆
        </button>
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={onCancel}>
          取消
        </button>
      </div>
    </div>
  )
}

function IssueOutcome({ issue }: { issue: CrewIssue }) {
  const sent = lineSentLabel(issue.lineSentAt)
  return (
    <>
      {issue.reply && <p className="notice notice--done pre-wrap">已回覆：{issue.reply}</p>}
      {issue.changeOrderId && <span>{changeOrderOutcome(issue)}</span>}
      {issue.todoId && <span>{issue.todoDone ? '待辦已完成' : '已加入待辦'}</span>}
      {(issue.changeOrderId || issue.todoId) && (
        <div className="button-row">
          {issue.changeOrderId && (
            <Link className="button button--secondary button--small" to={`/change-orders/${issue.changeOrderId}`}>
              看變更單
            </Link>
          )}
          {issue.todoId && (
            <a className="button button--secondary button--small" href={`#${caseTodosAnchor}`}>
              看待辦
            </a>
          )}
        </div>
      )}
      {sent && <span className="reminder-done">{sent}</span>}
    </>
  )
}

type ItemProps = { issue: CrewIssue; onUpdated: (updated: CrewIssue) => void; onTodosAdded?: () => void }

function IssueItem({ issue, onUpdated, onTodosAdded }: ItemProps) {
  const [replying, setReplying] = useState(false)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const badge = crewIssueBadge(issue)
  const open = issue.status === 'open'

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function share() {
    setToken((await api.crewAssignmentLink(issue.crewAssignmentId)).token)
  }

  function handle(action: () => Promise<CrewIssue>) {
    return run(async () => {
      onUpdated(await action())
      setReplying(false)
      await share()
    })
  }

  function convertToTodo() {
    return handle(async () => {
      const updated = await api.convertCrewIssueToTodo(issue.id)
      onTodosAdded?.()
      return updated
    })
  }

  return (
    <li className="group__item">
      <div className="row">
        <span className="group__title">{[issue.trade.trim(), issue.reporter].filter(Boolean).join('・')}</span>
        <StatusBadge status={badge.badge} label={badge.text} />
      </div>
      <p className="pre-wrap">{issue.description}</p>
      <span className="muted">{formatNearDateTime(issue.createdAt)} 回報</span>
      {issue.photoIds.length > 0 && (
        <div className="photo-grid">
          {issue.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt="師傅拍的現場問題" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <IssueOutcome issue={issue} />
      <ErrorText message={error} />
      {token && (
        <div className="stack" role="status">
          <ShareActions
            reveal
            key={crewIssueMessage(issue)}
            token={token}
            message={crewIssueMessage(issue)}
            title="傳 LINE 告訴師傅"
            previewLabel="預覽師傅畫面"
            onShared={() => run(async () => onUpdated(await api.recordCrewIssueLineSent(issue.id)))}
          />
          <button type="button" className="button button--quiet button--small" onClick={() => setToken('')}>
            完成
          </button>
        </div>
      )}
      {replying && <ReplyForm issue={issue} busy={busy} onSubmit={(reply) => handle(() => api.replyCrewIssue(issue.id, reply))} onCancel={() => setReplying(false)} />}
      {!token && !replying && issue.status !== 'withdrawn' && (
        <div className="button-row">
          {!open && (
            <button type="button" className="button button--line button--small" disabled={busy} onClick={() => run(share)}>
              {issue.resultUntold ? 'LINE 告訴師傅' : 'LINE 回覆師傅'}
            </button>
          )}
          <button type="button" className={`button button--small ${open ? 'button--primary' : 'button--secondary'}`} disabled={busy} onClick={() => setReplying(true)}>
            {issue.reply ? '修改回覆' : '回覆師傅'}
          </button>
          {!issue.changeOrderId && (
            <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => handle(() => api.convertCrewIssueToChangeOrder(issue.id))}>
              轉成變更單草稿
            </button>
          )}
          {!issue.todoId && (
            <button type="button" className="button button--secondary button--small" disabled={busy} onClick={convertToTodo}>
              轉成待辦
            </button>
          )}
          {issue.resultUntold && (
            <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => run(async () => onUpdated(await api.dismissCrewIssueResult(issue.id)))}>
              不用通知
            </button>
          )}
          {open && (
            <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => handle(() => api.dismissCrewIssue(issue.id))}>
              不處理
            </button>
          )}
        </div>
      )}
    </li>
  )
}

const shownIssues = 3

type Props = { caseId: number; onChanged?: () => void; onTodosAdded?: () => void }

function CaseCrewIssues({ caseId, onChanged, onTodosAdded }: Props) {
  const [issues, setIssues] = useState<CrewIssue[]>([])
  const [handledHere, setHandledHere] = useState<number[]>([])
  const [error, setError] = useState('')
  const { hash, key } = useLocation()
  const visit = `${key}${hash}`
  const linked = hash === `#${crewIssuesAnchor}`
  const [choice, setChoice] = useState<{ visit: string; open: boolean } | null>(null)
  const section = useRef<HTMLElement>(null)

  const { changed } = useFreshLoad(
    caseId,
    () => api.listCrewIssues(caseId),
    (listed) => setIssues(Array.isArray(listed) ? listed : []),
    (failure) => setError(errorMessage(failure)),
  )

  const shown = issues.length > 0
  useEffect(() => {
    if (shown && linked && section.current) {
      return revealWhenSettled(section.current)
    }
  }, [shown, linked, visit])

  if (!shown) {
    return <ErrorText message={error} />
  }

  function updated(issue: CrewIssue) {
    setIssues((current) => current.map((listed) => (listed.id === issue.id ? issue : listed)))
    changed()
    setHandledHere((current) => [...current, issue.id])
    onChanged?.()
  }

  const unanswered = issues.filter(needsFollowUp)
  const current = issues.filter((issue) => needsFollowUp(issue) || handledHere.includes(issue.id))
  const past = issues.filter((issue) => !current.includes(issue))
  const { first, hidden } = foldRows(current, shownIssues)
  const open = linked && choice?.visit !== visit ? true : (choice?.open ?? false)
  const row = (issue: CrewIssue) => <IssueItem key={issue.id} issue={issue} onUpdated={updated} onTodosAdded={onTodosAdded} />
  return (
    <section ref={section} id={crewIssuesAnchor} className="stack" aria-label="師傅回報的現場問題">
      <h2 className="section-title">
        師傅回報的現場問題{unanswered.length > 0 && <span className="muted">（{unanswered.length} 件待處理）</span>}
      </h2>
      {current.length > 0 && (
        <ul className="group">
          {(open ? current : first).map(row)}
          <MoreRows hidden={hidden} open={open} onToggle={() => setChoice({ visit, open: !open })} />
        </ul>
      )}
      {past.length > 0 && (
        <details>
          <summary className="muted">已處理 {past.length} 件</summary>
          <ul className="group">{past.map(row)}</ul>
        </details>
      )}
    </section>
  )
}

export default CaseCrewIssues
