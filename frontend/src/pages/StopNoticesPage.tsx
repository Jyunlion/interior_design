import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { Case, StopNotice, StopNoticeBilling, StopNoticeCase, StopNoticeCrew } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PreBreakBilling from '../components/PreBreakBilling.tsx'
import ResumeChecklist from '../components/ResumeChecklist.tsx'
import ShareActions from '../components/ShareActions.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { listRealCases } from '../lib/realCases.ts'
import { activeNoticeCases, clientStopNoticeMessage, crewStopNoticeMessage, newStopNoticeDraft, parseStopNotice, stopNoticeDraft, type StopNoticeDraft, type StopNoticeField } from '../lib/stopNotices.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { casePageApi } from '../api/casePage.ts'
import { visitsApi } from '../api/visits.ts'
import { errorMessage } from '../api/request.ts'
import { formatDayRange } from '../lib/dateText.ts'
import { noticeStatus, unsentCases } from '../lib/stopNoticeStatus.ts'
import SeenBy from '../components/SeenBy.tsx'

type Editing = { id: number | null; draft: StopNoticeDraft }

type MessageTarget = { key: string; token: string; message: string; title: string; assignmentId: number }

function LinkMessageButton({ label, ariaLabel, open, onOpen }: { label: string; ariaLabel: string; open: () => Promise<MessageTarget>; onOpen: (target: MessageTarget) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleClick() {
    setBusy(true)
    try {
      onOpen(await open())
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="button button--secondary button--small" aria-label={ariaLabel} disabled={busy} onClick={handleClick}>
        {label}
      </button>
      <ErrorText message={error} />
    </>
  )
}

function SentBadge({ label, sentAt }: { label: string; sentAt: string | null }) {
  return <span className={`badge badge--${sentAt ? 'confirmed' : 'warning'}`}>{`${label}${sentAt ? '已傳' : '未傳'}`}</span>
}

function NoticeCaseRow({
  notice,
  linked,
  billing,
  onRecorded,
}: {
  notice: StopNotice
  linked: StopNoticeCase
  billing: StopNoticeBilling[]
  onRecorded: (notice: StopNotice) => void
}) {
  const [target, setTarget] = useState<MessageTarget | null>(null)
  const [error, setError] = useState('')

  async function handleShared(shared: MessageTarget) {
    try {
      onRecorded(await visitsApi.recordStopNoticeSent(notice.id, { caseId: linked.caseId, assignmentId: shared.assignmentId }))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function clientTarget(): Promise<MessageTarget> {
    const { token } = await casePageApi.progressLink(linked.caseId)
    return { key: 'client', token, message: clientStopNoticeMessage(notice, linked, billing), title: `傳給${linked.clientName.trim() || '業主'}`, assignmentId: 0 }
  }

  async function crewTarget(crew: StopNoticeCrew): Promise<MessageTarget> {
    const { token } = await casePageApi.crewAssignmentLink(crew.assignmentId)
    return { key: `crew-${crew.assignmentId}`, token, message: crewStopNoticeMessage(notice, linked.name, crew), title: `傳給${crew.crewName || crew.trade}`, assignmentId: crew.assignmentId }
  }

  return (
    <li>
      <strong>{linked.name}</strong>
      <p className="stop-notice__sent">
        <SentBadge label="業主" sentAt={linked.clientSentAt} />
        {linked.crews.map((crew) => (
          <SentBadge key={crew.assignmentId} label={crew.crewName || crew.trade} sentAt={crew.sentAt} />
        ))}
      </p>
      <div className="button-row">
        <LinkMessageButton label="業主訊息" ariaLabel={`${linked.name}業主訊息`} open={clientTarget} onOpen={setTarget} />
        {linked.crews.map((crew) => (
          <LinkMessageButton
            key={crew.assignmentId}
            label={`師傅訊息：${crew.trade}・${crew.crewName || '未填師傅'}`}
            ariaLabel={`${linked.name}${crew.trade}師傅訊息`}
            open={() => crewTarget(crew)}
            onOpen={setTarget}
          />
        ))}
      </div>
      {linked.crews.length === 0 && <p className="hint">這案沒有還沒做完的排程，不用通知師傅。</p>}
      {target && <ShareActions reveal key={target.key} token={target.token} message={target.message} title={target.title} previewLabel="預覽連結" onShared={() => handleShared(target)} />}
      <ErrorText message={error} />
    </li>
  )
}

function NoticeCard({ notice, today, onEdit, onDeleted, onRecorded }: { notice: StopNotice; today: string; onEdit: () => void; onDeleted: () => void; onRecorded: (notice: StopNotice) => void }) {
  const [sending, setSending] = useState(false)
  const [withBilling, setWithBilling] = useState(false)
  const [error, setError] = useState('')
  const status = noticeStatus(notice, today)
  const unsent = unsentCases(notice).length
  const upcoming = notice.startsOn > today
  const billing = upcoming ? notice.billing : []

  async function handleDelete() {
    try {
      await visitsApi.deleteStopNotice(notice.id)
      onDeleted()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <article className="card stack" aria-label={notice.title}>
      <p className="stop-notice__title">
        <strong>{notice.title}</strong>
        <span className={`badge badge--${status.badge}`}>{status.text}</span>
      </p>
      <p>
        {formatDayRange(notice.startsOn, notice.endsOn)}・套用 {notice.cases.length} 案
      </p>
      {unsent > 0 && <p className="hint">還有 {unsent} 案沒通知完。</p>}
      <p className="hint">{status.onLinks ? '業主進度連結與師傅連結正在顯示這則公告。' : status.text === '已結束' ? '已結束，連結不再顯示；停工日仍算在案件的不施工日。' : '開始前 14 天起才會出現在連結上。'}</p>
      {notice.resume && <ResumeChecklist notice={{ title: notice.title, resume: notice.resume }} />}
      {upcoming && <PreBreakBilling notice={{ cases: notice.cases, billing }} />}
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" onClick={onEdit}>
          編輯
        </button>
        <button type="button" className="button button--secondary button--small" aria-expanded={sending} onClick={() => setSending(!sending)}>
          {sending ? '收起傳送清單' : '傳給業主與師傅'}
        </button>
      </div>
      {sending && (
        <>
          {billing.length > 0 && (
            <label className="checkbox">
              <input type="checkbox" checked={withBilling} onChange={(e) => setWithBilling(e.target.checked)} />
              業主訊息附上「停工前請款：第幾期多少錢」
            </label>
          )}
          <ul className="stop-notice-cases">
            {notice.cases.map((linked) => (
              <NoticeCaseRow
                key={`${linked.caseId}-${withBilling}`}
                notice={notice}
                linked={linked}
                billing={withBilling ? billing.filter((b) => b.caseId === linked.caseId) : []}
                onRecorded={onRecorded}
              />
            ))}
          </ul>
        </>
      )}
      <details>
        <summary>刪除這則公告</summary>
        <p className="hint">刪除後連結不再顯示，這幾天也會從案件的不施工日拿掉。</p>
        <button type="button" className="button button--danger-text button--small" onClick={handleDelete}>
          確定刪除
        </button>
      </details>
      <ErrorText message={error} />
    </article>
  )
}

function NoticeForm({ editing, cases, onCancel, onSaved }: { editing: Editing; cases: Case[]; onCancel: () => void; onSaved: (notice: StopNotice) => void }) {
  const [draft, setDraft] = useState(editing.draft)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fields = useFieldError<StopNoticeField>()
  const choices = cases.filter((c) => activeNoticeCases([c]).length > 0 || editing.draft.caseIds.includes(c.id))

  function update(patch: Partial<StopNoticeDraft>, field: StopNoticeField) {
    setDraft({ ...draft, ...patch })
    fields.clear(field)
  }

  function toggleCase(id: number, checked: boolean) {
    update({ caseIds: checked ? [...draft.caseIds, id] : draft.caseIds.filter((caseId) => caseId !== id) }, 'caseIds')
  }

  async function store(): Promise<boolean> {
    const parsed = parseStopNotice(draft)
    if ('error' in parsed) {
      fields.fail(parsed.field, parsed.error)
      return false
    }
    setBusy(true)
    try {
      onSaved(editing.id === null ? await visitsApi.createStopNotice(parsed.input) : await visitsApi.updateStopNotice(editing.id, parsed.input))
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: draft, what: draft.title.trim() || '停工公告', save: store })

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label={editing.id === null ? '新增停工公告' : '編輯停工公告'}>
      <label className="field">
        <span>標題</span>
        <input className="input" value={draft.title} maxLength={30} onChange={(e) => update({ title: e.target.value }, 'title')} {...fields.control('title')} />
        <ErrorText id={fields.errorId('title')} message={fields.message('title')} />
      </label>
      <div className="grid-2">
        <label className="field">
          <span>停工開始</span>
          <input className="input" type="date" value={draft.startsOn} onChange={(e) => update({ startsOn: e.target.value }, 'startsOn')} {...fields.control('startsOn')} />
          <ErrorText id={fields.errorId('startsOn')} message={fields.message('startsOn')} />
        </label>
        <label className="field">
          <span>停工結束（含）</span>
          <input className="input" type="date" value={draft.endsOn} min={draft.startsOn || undefined} onChange={(e) => update({ endsOn: e.target.value }, 'endsOn')} {...fields.control('endsOn')} />
          <ErrorText id={fields.errorId('endsOn')} message={fields.message('endsOn')} />
        </label>
      </div>
      <label className="field">
        <span>
          公告內容
          <SeenBy who="both" />
        </span>
        <textarea className="input" rows={3} maxLength={500} value={draft.message} onChange={(e) => update({ message: e.target.value }, 'message')} {...fields.control('message')} />
        <ErrorText id={fields.errorId('message')} message={fields.message('message')} />
      </label>
      <fieldset className="fieldset stack" ref={fields.control('caseIds').ref} aria-describedby={fields.control('caseIds')['aria-describedby']}>
        <legend>套用案件</legend>
        <p className="hint">停工期間會算成這些案件的不施工日。</p>
        {choices.length === 0 && <p className="muted">目前沒有進行中的案件。</p>}
        {choices.map((c) => (
          <label key={c.id} className="checkbox">
            <input type="checkbox" checked={draft.caseIds.includes(c.id)} onChange={(e) => toggleCase(c.id, e.target.checked)} />
            {c.name}
          </label>
        ))}
        <ErrorText id={fields.errorId('caseIds')} message={fields.message('caseIds')} />
      </fieldset>
      <ErrorText message={error} reveal />
      <ActionBar>
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存公告
        </button>
      </ActionBar>
    </form>
  )
}

const sampleNotice: SketchRow[] = [
  { name: '春節停工', detail: '2/4～2/12', end: '開始前 14 天出現在連結上' },
  { name: '林小姐', detail: '業主', end: '已傳' },
  { name: '阿明師傅', detail: '水電', end: '已傳' },
]

function StopNoticesPage() {
  const [notices, setNotices] = useState<StopNotice[] | null>(null)
  const [cases, setCases] = useState<Case[]>([])
  const [editing, setEditing] = useState<Editing | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const today = todayInTaipei()

  function load() {
    Promise.all([api.listStopNotices(), listRealCases()])
      .then(([loaded, listed]) => {
        setNotices(loaded)
        setCases(listed)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }

  useEffect(load, [])

  function startNew() {
    setEditing({ id: null, draft: newStopNoticeDraft(activeNoticeCases(cases).map((c) => c.id)) })
    setStatus('')
  }

  function replaceNotice(notice: StopNotice) {
    setNotices((current) => (current ?? []).map((n) => (n.id === notice.id ? notice : n)))
  }

  function saved(notice: StopNotice) {
    setNotices((current) => [notice, ...(current ?? []).filter((n) => n.id !== notice.id)].sort((a, b) => b.endsOn.localeCompare(a.endsOn)))
    setEditing(null)
    setStatus('已儲存。按「傳給業主與師傅」逐案產生 LINE 文字。')
  }

  const add = (
    <button type="button" className="button button--primary" onClick={startNew}>
      新增停工公告
    </button>
  )

  return (
    <main className="page page--with-bar">
      <PageHeader title="停工公告" backTo="/studio" />
      {notices === null ? (
        <>
          <ErrorText message={error} />
          {!error && <p className="muted">載入中…</p>}
        </>
      ) : editing ? (
        <NoticeForm editing={editing} cases={cases} onCancel={() => setEditing(null)} onSaved={saved} />
      ) : (
        <div className="stack">
          {notices.length === 0 && status && (
            <p className="muted" role="status">
              {status}
            </p>
          )}
          {notices.length === 0 && <EmptySketch title="還沒有停工公告" rows={sampleNotice} action={add} />}
          {notices.map((notice) => (
            <NoticeCard
              key={notice.id}
              notice={notice}
              today={today}
              onEdit={() => setEditing({ id: notice.id, draft: stopNoticeDraft(notice) })}
              onRecorded={replaceNotice}
              onDeleted={() => {
                setNotices((current) => (current ?? []).filter((n) => n.id !== notice.id))
                setStatus('已刪除，案件的不施工日已恢復。')
              }}
            />
          ))}
          {notices.length > 0 && <ActionBar status={status}>{add}</ActionBar>}
        </div>
      )}
    </main>
  )
}

export default StopNoticesPage
