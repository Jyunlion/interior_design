import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, MeetingInput, MeetingNote } from '../../api/types.ts'
import { meetingReminderMessage, meetingWaitingDays, waitedTooLong } from '../../lib/clientReminders.ts'
import { formatDateTime, todayInTaipei } from '../../lib/format.ts'
import { agendaPath, meetingAnchor } from '../../lib/agendaPath.ts'
import { meetingMessage } from '../../lib/meetings.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { shareUrl } from '../../lib/share.ts'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import '../../styles/meeting-note.css'

function MeetingsTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const { hash } = useLocation()
  const [notes, setNotes] = useState<MeetingNote[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listMeetings(caseData.id)
      .then((result) => {
        setNotes(result)
        setLoaded(true)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  useEffect(load, [load])

  useEffect(() => {
    const written = loaded && hash.startsWith(`#${meetingAnchor('')}`) ? document.getElementById(hash.slice(1)) : null
    return written ? revealWhenSettled(written) : undefined
  }, [loaded, hash])

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      setError('')
      load()
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  return (
    <section className="stack">
      <ErrorText message={error} />
      {adding ? (
        <MeetingForm
          initial={{ heldOn: todayInTaipei(), title: '', attendees: caseData.clientName, body: '' }}
          submitLabel="儲存"
          onCancel={() => setAdding(false)}
          onSubmit={async (input) => {
            const saved = await run(() => api.createMeeting(caseData.id, input))
            if (saved) {
              setAdding(false)
            }
            return saved
          }}
        />
      ) : (
        <div className="button-row button-row--split">
          <Link className="button button--secondary" to={agendaPath(caseData.id)}>
            準備這次要談的
          </Link>
          <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
            新增會議紀錄
          </button>
        </div>
      )}
      {loaded && notes.length === 0 && !adding && (
        <p className="empty">現場或電話討論後，把決定的事寫下來傳給業主確認，之後有爭議時就有書面依據。</p>
      )}
      {notes.length > 0 && (
        <ul className="group">
          {notes.map((note) => (
            <MeetingRow key={note.id} caseData={caseData} note={note} run={run} />
          ))}
        </ul>
      )}
    </section>
  )
}

type RowProps = {
  caseData: Case
  note: MeetingNote
  run: (action: () => Promise<unknown>) => Promise<boolean>
}

function MeetingRow({ caseData, note, run }: RowProps) {
  const [editing, setEditing] = useState(false)
  const confirmed = note.status === 'confirmed'
  const waitingDays = meetingWaitingDays(note, todayInTaipei())

  if (editing) {
    return (
      <li className="group__item">
        <MeetingForm
          initial={note}
          submitLabel={note.status === 'sent' ? '儲存（需重新傳給業主）' : '儲存'}
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const saved = await run(() => api.updateMeeting(note.id, input))
            if (saved) {
              setEditing(false)
            }
            return saved
          }}
        />
      </li>
    )
  }

  return (
    <li id={meetingAnchor(note.id)} className="group__item meeting-note">
      <div className="row">
        <span className="group__title">{note.title}</span>
        <StatusBadge status={note.status} />
      </div>
      <span className="muted">
        {formatPlanDay(note.heldOn)}
        {note.attendees && `・${note.attendees}`}
      </span>
      <p className="pre-wrap">{note.body}</p>
      {confirmed && (
        <p className="notice">
          {note.confirmedBy} 已於 {formatDateTime(note.confirmedAt)} 確認
        </p>
      )}
      {note.status === 'sent' && note.shareToken && <ShareActions token={note.shareToken} message={meetingMessage(caseData, note)} />}
      {waitingDays !== null && waitedTooLong(waitingDays) && (
        <ClientWaitReminder
          label="會議紀錄確認提醒"
          waiting={`傳出 ${waitingDays} 天，業主還沒確認`}
          message={meetingReminderMessage(caseData, note, shareUrl(note.shareToken))}
          lastRemindedAt={note.lastRemindedAt}
          remindCount={note.remindCount}
          onRemind={() => void run(() => api.recordMeetingReminder(note.id))}
        />
      )}
      {!confirmed && (
        <div className="button-row">
          {note.status === 'draft' && (
            <button type="button" className="button button--primary button--small" onClick={() => run(() => api.sendMeeting(note.id))}>
              傳給業主確認
            </button>
          )}
          <button type="button" className="button button--secondary button--small" onClick={() => setEditing(true)}>
            修改
          </button>
          <ProposalDelete label={note.title} action="刪除" linkSent={note.status === 'sent'} onDelete={deleteThenReload(run, () => api.deleteMeeting(note.id))} />
        </div>
      )}
    </li>
  )
}

type FormProps = {
  initial: MeetingInput
  submitLabel: string
  onCancel: () => void
  onSubmit: (input: MeetingInput) => Promise<boolean>
}

function MeetingForm({ initial, submitLabel, onCancel, onSubmit }: FormProps) {
  const [input, setInput] = useState<MeetingInput>({ heldOn: initial.heldOn, title: initial.title, attendees: initial.attendees, body: initial.body })
  const [busy, setBusy] = useState(false)

  const complete = input.title.trim() !== '' && input.body.trim() !== '' && input.heldOn !== ''

  async function store(): Promise<boolean> {
    if (!complete) {
      return false
    }
    setBusy(true)
    const saved = await onSubmit(input)
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: input, what: input.title.trim() || '會議紀錄', save: store })

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <div className="grid-2">
        <label className="field">
          <span>日期</span>
          <input className="input" type="date" value={input.heldOn} onChange={(e) => setInput({ ...input, heldOn: e.target.value })} />
        </label>
        <label className="field">
          <span>參與者</span>
          <input className="input" placeholder="例：王先生、水電師傅" value={input.attendees} onChange={(e) => setInput({ ...input, attendees: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>主題</span>
        <input className="input" placeholder="例：廚房現場討論" value={input.title} onChange={(e) => setInput({ ...input, title: e.target.value })} />
      </label>
      <label className="field">
        <span>決議事項</span>
        <textarea
          className="input"
          rows={5}
          placeholder={'1. 廚房改 L 型，水槽靠窗\n2. 冰箱位置移到右側'}
          value={input.body}
          onChange={(e) => setInput({ ...input, body: e.target.value })}
        />
      </label>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !complete}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export default MeetingsTab
