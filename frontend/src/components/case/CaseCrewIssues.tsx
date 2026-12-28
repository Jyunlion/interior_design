import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import type { CrewIssue } from '../../api/types.ts'
import { answerOrder, changeOrderOutcome, crewIssueBadge, crewIssueMessage, draftUnsent, maxCrewIssueReply, needsFollowUp } from '../../lib/crewIssues.ts'
import { lineSentLabel } from '../../lib/crewRequests.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { bringIntoView, revealWhenSettled } from '../../lib/reveal.ts'
import { caseTodosAnchor } from '../../lib/todos.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { useGuardedClose, useKeepTyping } from '../../lib/unsavedEdits.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { useRowMenu } from '../useRowMenu.tsx'
import '../../styles/site-issue.css'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { casePageApi } from '../../api/casePage.ts'
import { visitsApi } from '../../api/visits.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { crewIssuesAnchor } from '../../lib/casePlaces.ts'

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
          autoFocus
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

function IssueOutcome({ issue, ownsOrderLink }: { issue: CrewIssue; ownsOrderLink: boolean }) {
  const sent = lineSentLabel(issue.lineSentAt)
  return (
    <>
      {issue.reply && <p className="site-issue__reply pre-wrap">已回覆：{issue.reply}</p>}
      {issue.changeOrderId && (
        <div className="row">
          <span>{changeOrderOutcome(issue)}</span>
          {!ownsOrderLink && (
            <Link className="button button--quiet button--small" to={`/change-orders/${issue.changeOrderId}`}>
              看變更單
            </Link>
          )}
        </div>
      )}
      {issue.todoId && (
        <div className="row">
          <span>{issue.todoDone ? '待辦已完成' : '已加入待辦'}</span>
          <a className="button button--quiet button--small" href={`#${caseTodosAnchor}`}>
            看待辦
          </a>
        </div>
      )}
      {sent && <span className="reminder-done">{sent}</span>}
    </>
  )
}

const photoAlt = '師傅拍的現場問題'

function IssuePhotos({ ids, onView }: { ids: number[]; onView: (photoId: number) => void }) {
  return (
    <div className="site-issue__photos">
      {ids.map((id, index) => (
        <button key={id} type="button" aria-label={`看大圖 ${index + 1}`} onClick={() => onView(id)}>
          <img src={index === 0 ? screenUrl(photoUrl(id)) : thumbUrl(photoUrl(id))} alt={photoAlt} loading="lazy" />
        </button>
      ))}
    </div>
  )
}

type ItemProps = { issue: CrewIssue; past?: boolean; onUpdated: (updated: CrewIssue) => void; onTodosAdded?: () => void; onNext?: () => void; onView?: (photoId: number) => void }

function IssueItem({ issue, past = false, onUpdated, onTodosAdded, onNext, onView }: ItemProps) {
  const [replying, setReplying] = useState(false)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const badge = crewIssueBadge(issue)
  const open = issue.status === 'open'
  const draft = draftUnsent(issue)
  const who = [issue.trade.trim(), issue.reporter].filter(Boolean).join('・')
  const acting = !token && !replying && issue.status !== 'withdrawn'
  const replyLabel = issue.reply ? '修改回覆' : '回覆師傅'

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
    setToken((await casePageApi.crewAssignmentLink(issue.crewAssignmentId)).token)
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
      const updated = await visitsApi.convertCrewIssueToTodo(issue.id)
      onTodosAdded?.()
      return updated
    })
  }

  const { menu } = useRowMenu({
    subject: who,
    actions: [
      ...(draft ? [{ label: 'LINE 回覆師傅', disabled: busy, onSelect: () => void run(share) }] : []),
      ...(open ? [] : [{ label: replyLabel, disabled: busy, onSelect: () => setReplying(true) }]),
      ...(issue.changeOrderId ? [] : [{ label: '轉成變更單草稿', disabled: busy, onSelect: () => void handle(() => visitsApi.convertCrewIssueToChangeOrder(issue.id)) }]),
      ...(issue.todoId ? [] : [{ label: '轉成待辦', disabled: busy, onSelect: () => void convertToTodo() }]),
      ...(issue.resultUntold ? [{ label: '不用通知', disabled: busy, onSelect: () => void run(async () => onUpdated(await visitsApi.dismissCrewIssueResult(issue.id))) }] : []),
      ...(open ? [{ label: '不處理', disabled: busy, onSelect: () => void handle(() => visitsApi.dismissCrewIssue(issue.id)) }] : []),
    ],
  })

  function finish() {
    setToken('')
    onNext?.()
  }

  function mainAction() {
    if (open) {
      return (
        <button type="button" className="button button--primary" disabled={busy} onClick={() => setReplying(true)}>
          {replyLabel}
        </button>
      )
    }
    if (draft) {
      return (
        <Link className="button button--primary" to={`/change-orders/${issue.changeOrderId}`}>
          看變更單
        </Link>
      )
    }
    return (
      <button type="button" className={`button ${issue.resultUntold ? 'button--line' : 'button--secondary button--small'}`} disabled={busy} onClick={() => run(share)}>
        {issue.resultUntold ? 'LINE 告訴師傅' : 'LINE 回覆師傅'}
      </button>
    )
  }

  return (
    <li className={past ? 'group__item' : 'group__item site-issue'}>
      {onView && issue.photoIds.length > 0 && <IssuePhotos ids={issue.photoIds} onView={onView} />}
      <div className="site-issue__words">
        <div className="row">
          <span className="group__title">{who}</span>
          <StatusBadge status={badge.badge} label={badge.text} />
        </div>
        <p className="site-issue__text pre-wrap">{issue.description}</p>
        <span className="muted">{formatNearDateTime(issue.createdAt)} {issue.takenOverFrom && `接手${issue.takenOverFrom}時`}回報</span>
        {!onView && <PhotoLinks ids={issue.photoIds} srcFor={photoUrl} alt={photoAlt} />}
        <IssueOutcome issue={issue} ownsOrderLink={draft && acting} />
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
              onShared={() => run(async () => onUpdated(await visitsApi.recordCrewIssueLineSent(issue.id)))}
            />
            <button type="button" className={`button button--small ${onNext ? 'button--secondary' : 'button--quiet'}`} onClick={finish}>
              {onNext ? '下一件 ›' : '完成'}
            </button>
          </div>
        )}
        {replying && <ReplyForm issue={issue} busy={busy} onSubmit={(reply) => handle(() => visitsApi.replyCrewIssue(issue.id, reply))} onCancel={() => setReplying(false)} />}
        {acting && (
          <div className="card-foot">
            {mainAction()}
            {menu}
          </div>
        )}
      </div>
    </li>
  )
}

const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

type Props = { caseId: number; onChanged?: () => void; onTodosAdded?: () => void }

function CaseCrewIssues({ caseId, onChanged, onTodosAdded }: Props) {
  const [issues, setIssues] = useState<CrewIssue[]>([])
  const [handledHere, setHandledHere] = useState<Record<number, number>>({})
  const [shownId, setShownId] = useState(0)
  const [error, setError] = useState('')
  const { hash, key } = useLocation()
  const visit = `${key}${hash}`
  const linked = hash === `#${crewIssuesAnchor}`
  const section = useRef<HTMLElement>(null)
  const viewing = usePhotoViewing()

  const { changed } = useFreshLoad(
    caseId,
    () => casePageApi.listCrewIssues(caseId),
    (listed) => setIssues(Array.isArray(listed) ? listed : []),
    (failure) => setError(errorMessage(failure)),
  )

  const shown = issues.length > 0
  useEffect(() => {
    if (shown && linked && section.current) {
      return revealWhenSettled(section.current)
    }
  }, [shown, linked, visit])

  const show = useGuardedClose(section, (id: number) => {
    setShownId(id)
    if (section.current) {
      bringIntoView(section.current, 'start', 'auto')
    }
  })

  function goOn(id: number) {
    show(id)
    section.current?.focus({ preventScroll: true })
  }

  if (!shown) {
    return <ErrorText message={error} />
  }

  function updated(issue: CrewIssue) {
    const before = issues.find((listed) => listed.id === issue.id) ?? issue
    setIssues((current) => current.map((listed) => (listed.id === issue.id ? issue : listed)))
    changed()
    setHandledHere((current) => ({ [issue.id]: answerOrder(before), ...current }))
    setShownId(issue.id)
    onChanged?.()
  }

  const rank = (issue: CrewIssue) => handledHere[issue.id] ?? answerOrder(issue)
  const isCurrent = (issue: CrewIssue) => needsFollowUp(issue) || issue.id in handledHere
  const unanswered = issues.filter(needsFollowUp).length
  const current = issues.filter(isCurrent).sort((a, b) => rank(a) - rank(b))
  const past = issues.filter((issue) => !isCurrent(issue))
  const issue = current.find(({ id }) => id === shownId) ?? current.find(needsFollowUp)
  const place = current.findIndex(({ id }) => id === issue?.id)
  const next = [...current.slice(place + 1), ...current.slice(0, Math.max(place, 0))].find(needsFollowUp)
  const photos = issue ? issue.photoIds.map((id, index) => viewerPhoto(id, `${photoAlt} ${index + 1}`, [issue.trade, issue.reporter].filter(Boolean).join('・'), issue.description)) : []
  const viewed = photos.findIndex(({ item }) => item.photoId === viewing.viewed)
  return (
    <section ref={section} id={crewIssuesAnchor} tabIndex={-1} className="site-issues stack" aria-label="師傅回報的現場問題">
      <div className="row">
        <h3 className="section-title">
          現場問題{unanswered > 0 && <span className="muted">（{unanswered} 件待處理）</span>}
        </h3>
        {current.length > 1 && (
          <div className="site-issues__turn" role="group" aria-label="換一件問題">
            <button type="button" aria-label="上一件問題" disabled={place === 0} onClick={() => show(current[place - 1].id)}>
              ‹
            </button>
            <span>
              {place + 1}／{current.length}
            </span>
            <button type="button" aria-label="下一件問題" disabled={place === current.length - 1} onClick={() => show(current[place + 1].id)}>
              ›
            </button>
          </div>
        )}
      </div>
      {issue && (
        <ul className="group">
          <IssueItem key={issue.id} issue={issue} onUpdated={updated} onTodosAdded={onTodosAdded} onNext={next && (() => goOn(next.id))} onView={viewing.open} />
        </ul>
      )}
      {past.length > 0 && (
        <details>
          <summary className="muted">已處理 {past.length} 件</summary>
          <ul className="group">
            {past.map((handled) => (
              <IssueItem key={handled.id} past issue={handled} onUpdated={updated} onTodosAdded={onTodosAdded} />
            ))}
          </ul>
        </details>
      )}
      {viewed >= 0 && (
        <Suspense>
          <PhotoViewer photos={photos} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />
        </Suspense>
      )}
    </section>
  )
}

export default CaseCrewIssues
