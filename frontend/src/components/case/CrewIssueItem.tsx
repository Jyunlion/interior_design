import { Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { CrewFixer, CrewIssue, CrewIssuePayOffer } from '../../api/types.ts'
import { changeOrderOutcome, crewFixMessage, crewIssueBadge, crewIssueMessage, draftUnsent, fixHoldsUp, fixOpen, issuePhotoAlt, maxCrewIssueReply } from '../../lib/crewIssues.ts'
import { extraAskText, extraPending } from '../../lib/crewExtras.ts'
import { newPayText } from '../../lib/crewIssuePay.ts'
import { fixerName, nextCrewText } from '../../lib/crewFixes.ts'
import { monthDay } from '../../lib/dateText.ts'
import { shareUrl } from '../../lib/share.ts'
import { lineSentLabel } from '../../lib/crewRequests.ts'
import { formatNearDateTime, formatShortDateTime, todayInTaipei } from '../../lib/format.ts'
import { caseTodosAnchor } from '../../lib/todos.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import SeenBy from '../SeenBy.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { revealPanel } from '../../lib/reveal.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { useRowMenu } from '../useRowMenu.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { visitsApi } from '../../api/visits.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { schedulePath } from '../../lib/casePlaces.ts'

const CrewPayOffer = lazyPage(() => import('../CrewPayOffer.tsx'))

const toCrewLine = (trade: string) => `LINE 傳給${trade.trim()}師傅`

type ReplyFormProps = { issue: CrewIssue; busy: boolean; onSubmit: (reply: string) => void; onCancel: () => void }

function ReplyForm({ issue, busy, onSubmit, onCancel }: ReplyFormProps) {
  const [reply, setReply] = useState(issue.reply)
  const field = useFieldError<'reply'>()
  const { form } = useKeepTyping<HTMLDivElement>({ value: reply, what: '給師傅的回覆' })

  useEffect(() => revealPanel(form.current), [form])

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

function FixProgress({ issue }: { issue: CrewIssue }) {
  const { fix } = issue
  if (!fix) {
    return null
  }
  const who = fixerName(fix)
  const today = todayInTaipei()
  const { neededOn, doneAt, reportedAt, sentAt, assignmentId } = fix
  const waiting = nextCrewText({ forTrade: issue.trade, neededOn }, today)
  if (fix.state === 'done') {
    return <p className="site-issue__reply">{who}改好了，{formatShortDateTime(doneAt ?? '')} 你看過了</p>
  }
  if (fix.state === 'reported') {
    return (
      <p>
        {who} {formatShortDateTime(reportedAt ?? '')} 說改好了。
        <Link to={schedulePath(issue.caseId, assignmentId)}>看師傅拍的照片 ›</Link>
      </p>
    )
  }
  if (fix.state === 'unsent') {
    return <p>已記下請{who}回來改，傳給師傅才算通知</p>
  }
  return fixHoldsUp(issue, today) ? (
    <p className="notice notice--warning">
      {who}還沒回報改好，{waiting}。{formatShortDateTime(sentAt ?? '')} 傳過
    </p>
  ) : (
    <p>
      等{who}回來改{waiting && `，${waiting}`}・{formatShortDateTime(sentAt ?? '')} 傳過
    </p>
  )
}

function IssuePhotos({ ids, onView }: { ids: number[]; onView: (photoId: number) => void }) {
  return (
    <div className="site-issue__photos">
      {ids.map((id, index) => (
        <button key={id} type="button" aria-label={`看大圖 ${index + 1}`} onClick={() => onView(id)}>
          <img src={index === 0 ? screenUrl(photoUrl(id)) : thumbUrl(photoUrl(id))} alt={issuePhotoAlt} loading="lazy" />
        </button>
      ))}
    </div>
  )
}

type Panel = { to: 'reporter' | 'fixer' | 'pay' | 'extra'; token: string; newPay?: string }

type ItemProps = { issue: CrewIssue; caseName: string; past?: boolean; onUpdated: (updated: CrewIssue) => void; onTodosAdded?: () => void; onNext?: () => void; onView?: (photoId: number) => void }

function CrewIssueItem({ issue, caseName, past = false, onUpdated, onTodosAdded, onNext, onView }: ItemProps) {
  const [replying, setReplying] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const badge = crewIssueBadge(issue)
  const open = issue.status === 'open'
  const draft = draftUnsent(issue)
  const who = [issue.trade.trim(), issue.reporter].filter(Boolean).join('・')
  const fixing = fixOpen(issue)
  const [fixer, ...otherFixers] = issue.status === 'withdrawn' || fixing ? [] : (issue.fixers ?? [])
  const acting = !panel && !replying && issue.status !== 'withdrawn'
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

  async function share(newPay = '') {
    setPanel({ to: 'reporter', token: (await casePageApi.crewAssignmentLink(issue.crewAssignmentId)).token, newPay })
  }

  const tell = () => (issue.payOffer ? setPanel({ to: 'pay', token: '' }) : void run(() => share()))

  const tellWithPay = (offer: CrewIssuePayOffer, amount: number | null) =>
    run(async () => {
      if (amount === null) {
        return share()
      }
      await visitsApi.setCrewAgreedPay(issue.crewAssignmentId, amount, undefined, [{ issueId: issue.id, included: issue.changeOrderStatus === 'approved' }])
      await share(newPayText(offer.agreedPay, amount))
      onUpdated({ ...issue, payOffer: undefined })
    })

  async function shareWithFixer(visitId: number) {
    setPanel({ to: 'fixer', token: (await casePageApi.crewAssignmentLink(visitId)).token })
  }

  function askForFix(visitId: number) {
    return run(async () => {
      onUpdated(await visitsApi.askForCrewFix(issue.id, visitId))
      setReplying(false)
      await shareWithFixer(visitId)
    })
  }

  const askAction = (asked: CrewFixer) => ({ label: `請${fixerName(asked)}回來改（${monthDay(asked.startsOn)} 進場）`, disabled: busy, onSelect: () => void askForFix(asked.assignmentId) })

  const updateFix = (action: (id: number) => Promise<CrewIssue>) => void run(async () => onUpdated(await action(issue.id)))

  function fixActions() {
    const { fix } = issue
    if (!fix || !fixing) {
      return [...(fixer && !open ? [askAction(fixer)] : []), ...otherFixers.map(askAction)]
    }
    return [
      ...(fix.state === 'unsent' ? [{ label: `已經跟${fix.trade}師傅說了`, disabled: busy, onSelect: () => updateFix(visitsApi.recordCrewFixSent) }] : [{ label: `LINE 告訴${issue.trade}師傅`, disabled: busy, onSelect: () => void run(() => share()) }]),
      ...(fix.state === 'reported' ? [] : [{ label: '看過了，已經改好', disabled: busy, onSelect: () => void handle(() => visitsApi.settleCrewFix(issue.id)) }]),
      { label: `不用${fix.trade}改了`, disabled: busy, onSelect: () => updateFix(visitsApi.cancelCrewFix) },
    ]
  }

  function handle(action: () => Promise<CrewIssue>) {
    return run(async () => {
      onUpdated(await action())
      setReplying(false)
      await share()
    })
  }

  function reply(text: string) {
    return run(async () => {
      const replied = await visitsApi.replyCrewIssue(issue.id, text)
      onUpdated(replied)
      setReplying(false)
      await (extraPending(replied) ? setPanel({ to: 'extra', token: '' }) : share())
    })
  }

  const convertToChangeOrder = () => handle(() => visitsApi.convertCrewIssueToChangeOrder(issue.id))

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
      ...fixActions(),
      ...(draft ? [{ label: 'LINE 回覆師傅', disabled: busy, onSelect: () => void run(() => share()) }] : []),
      ...(open ? [] : [{ label: replyLabel, disabled: busy, onSelect: () => setReplying(true) }]),
      ...(issue.changeOrderId || extraPending(issue) ? [] : [{ label: '轉成變更單草稿', disabled: busy, onSelect: () => void convertToChangeOrder() }]),
      ...(issue.todoId ? [] : [{ label: '轉成待辦', disabled: busy, onSelect: () => void convertToTodo() }]),
      ...(issue.resultUntold ? [{ label: '不用通知', disabled: busy, onSelect: () => void run(async () => onUpdated(await visitsApi.dismissCrewIssueResult(issue.id))) }] : []),
      ...(open ? [{ label: '不處理', disabled: busy, onSelect: () => void handle(() => visitsApi.dismissCrewIssue(issue.id)) }] : []),
    ],
  })

  function finish() {
    setPanel(null)
    onNext?.()
  }

  function fixMainAction({ state, trade, assignmentId }: NonNullable<CrewIssue['fix']>) {
    if (state === 'reported') {
      return (
        <>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => handle(() => visitsApi.settleCrewFix(issue.id))}>
            看過了，改好了
          </button>
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => askForFix(assignmentId)}>
            還沒改好
          </button>
        </>
      )
    }
    return (
      <button type="button" className={`button ${state === 'unsent' || fixHoldsUp(issue, todayInTaipei()) ? 'button--primary' : 'button--secondary'}`} disabled={busy} onClick={() => run(() => shareWithFixer(assignmentId))}>
        {state === 'unsent' ? toCrewLine(trade) : `LINE 再問${trade}師傅`}
      </button>
    )
  }

  function mainAction() {
    if (issue.fix && fixing) {
      return fixMainAction(issue.fix)
    }
    if (open && fixer) {
      return (
        <>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => askForFix(fixer.assignmentId)}>
            請{fixerName(fixer)}回來改
          </button>
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => setReplying(true)}>
            {replyLabel}
          </button>
        </>
      )
    }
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
      <button type="button" className={`button ${issue.resultUntold ? 'button--primary' : 'button--secondary button--small'}`} disabled={busy} onClick={tell}>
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
        {!onView && <PhotoLinks ids={issue.photoIds} srcFor={photoUrl} alt={issuePhotoAlt} />}
        <FixProgress issue={issue} />
        <IssueOutcome issue={issue} ownsOrderLink={draft && acting} />
        <ErrorText message={error} />
        {panel?.to === 'fixer' && issue.fix && (
          <div className="stack" role="status">
            <ShareActions
              reveal
              token={panel.token}
              message={crewFixMessage(issue.fix, caseName, issue.photoIds.length > 0, shareUrl(panel.token))}
              title={`傳給${fixerName(issue.fix)}`}
              lineLabel={toCrewLine(issue.fix.trade)}
              previewLabel="預覽師傅畫面"
              onShared={() => run(async () => onUpdated(await visitsApi.recordCrewFixSent(issue.id)))}
            />
            <div className="button-row">
              {issue.fix.state === 'waiting' && !issue.lineSentAt && (
                <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => run(() => share())}>
                  也告訴{issue.trade}師傅 ›
                </button>
              )}
              <button type="button" className="button button--quiet button--small" onClick={finish}>
                {onNext ? '下一件 ›' : '完成'}
              </button>
            </div>
          </div>
        )}
        {panel?.to === 'extra' && (
          <div className="stack" role="group" aria-label="師傅要加錢">
            <p className="row">
              <strong>{extraAskText(issue)}，要請業主簽變更單嗎？</strong> <SeenBy who="me" />
            </p>
            <div className="button-row button-row--split">
              <button type="button" className="button button--secondary" disabled={busy} onClick={() => void run(() => share())}>
                先不開
              </button>
              <button type="button" className="button button--primary" disabled={busy} onClick={() => void convertToChangeOrder()}>
                開變更單
              </button>
            </div>
          </div>
        )}
        {panel?.to === 'pay' && issue.payOffer && (
          <Suspense>
            <CrewPayOffer offer={issue.payOffer} trade={issue.trade.trim()} busy={busy} onChoose={(amount) => void (issue.payOffer && tellWithPay(issue.payOffer, amount))} />
          </Suspense>
        )}
        {panel?.to === 'reporter' && (
          <div className="stack" role="status">
            <ShareActions
              reveal
              key={crewIssueMessage(issue)}
              token={panel.token}
              message={crewIssueMessage(issue, panel.newPay)}
              title={draft ? '變更單草稿開好了，先告訴師傅' : '傳 LINE 告訴師傅'}
              lineLabel={toCrewLine(issue.trade)}
              previewLabel="預覽師傅畫面"
              onShared={() => run(async () => onUpdated(await visitsApi.recordCrewIssueLineSent(issue.id)))}
            />
            <button type="button" className={`button button--small ${onNext ? 'button--secondary' : 'button--quiet'}`} onClick={finish}>
              {onNext ? '下一件 ›' : '完成'}
            </button>
          </div>
        )}
        {replying && <ReplyForm issue={issue} busy={busy} onSubmit={(text) => void reply(text)} onCancel={() => setReplying(false)} />}
        {acting && extraPending(issue) && (
          <div className="notice notice--action">
            <strong>{extraAskText(issue)}</strong>
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => void convertToChangeOrder()}>
              轉成變更單
            </button>
          </div>
        )}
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

export default CrewIssueItem
