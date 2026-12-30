import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { api } from '../../api/client.ts'
import type { Case, MeetingInput, MeetingNote } from '../../api/types.ts'
import { remindedOnText } from '../../lib/clientReminders.ts'
import { todoReminderMessage } from '../../lib/clientTodoReminders.ts'
import { meetingTodo } from '../../lib/combinedReminder.ts'
import { formatNearDate, formatNearDateTime, todayInTaipei } from '../../lib/format.ts'
import { agendaPath, meetingAnchor } from '../../lib/agendaPath.ts'
import { meetingMessage } from '../../lib/meetings.ts'
import { beforeSigning } from '../../lib/attention.ts'
import { useAskedVisit } from '../../lib/useAskedVisit.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import ActionBar from '../ActionBar.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import DocumentQuestions from './DocumentQuestions.tsx'
import ClientAppointments from './ClientAppointments.tsx'
import MeetingBody from '../meetings/MeetingBody.tsx'
import MeetingsWaiting from '../meetings/MeetingsWaiting.tsx'
import NextMeeting from '../meetings/NextMeeting.tsx'
import OpenedForm from '../OpenedForm.tsx'
import SavedLine from '../SavedLine.tsx'
import ShareActions from '../ShareActions.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useSavedRow } from '../../lib/useSavedRow.ts'
import '../../styles/meeting-note.css'
import { casePageApi } from '../../api/casePage.ts'
import { designApi } from '../../api/design.ts'
import { errorMessage } from '../../api/request.ts'

const sampleRows: SketchRow[] = [
  { name: '3/8 平面討論', detail: '廚房改開放式，主臥衣櫃做到頂', end: '業主已確認' },
  { name: '3/15 選磁磚', detail: '主浴用霧面灰，客浴維持白色', end: '等業主確認' },
]

function MeetingsTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const { hash } = useLocation()
  const booking = useAskedVisit()
  const [notes, setNotes] = useState<MeetingNote[]>([])
  const [loaded, setLoaded] = useState(false)
  const [questioned, setQuestioned] = useState<number[]>([])
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const savedRow = useSavedRow('meeting', notes.map(({ id }) => id))

  const { load } = useFreshLoad(
    caseData.id,
    () => casePageApi.listMeetings(caseData.id),
    (result) => {
      setNotes(result)
      setLoaded(true)
    },
    (failure) => setError(errorMessage(failure)),
  )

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

  function reminded() {
    void load()
    onChanged?.()
  }

  const booksHere = beforeSigning(caseData)
  const addNoteBar = (
    <ActionBar>
      <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
        新增會議紀錄
      </button>
    </ActionBar>
  )

  return (
    <section className="stack">
      <ErrorText message={error} />
      {booksHere ? (
        <>
          <ClientAppointments key={booking.arrival} caseData={caseData} asked={booking.visit} onChanged={onChanged} restingBar={adding ? undefined : addNoteBar} />
          <Link className="button button--secondary" to={agendaPath(caseData.id)}>
            準備這次要談的
          </Link>
        </>
      ) : (
        <NextMeeting caseData={caseData} />
      )}
      <DocumentQuestions caseId={caseData.id} clientName={caseData.clientName} kind="meeting" onChanged={onChanged} onWaiting={(_, askedOn) => setQuestioned(askedOn)} />
      <MeetingsWaiting caseData={caseData} notes={notes.filter(({ id }) => !questioned.includes(id))} onReminded={reminded} />
      {adding ? (
        <OpenedForm label="新增會議紀錄">
          <MeetingForm
            initial={{ heldOn: todayInTaipei(), title: '', attendees: caseData.clientName, body: '' }}
            submitLabel="儲存"
            onCancel={() => setAdding(false)}
            onSubmit={async (input) => {
              const saved = await run(async () => savedRow.mark((await designApi.createMeeting(caseData.id, input)).id, '已加入'))
              if (saved) {
                setAdding(false)
              }
              return saved
            }}
          />
        </OpenedForm>
      ) : (
        !booksHere && addNoteBar
      )}
      {loaded && notes.length === 0 && !adding && (
        <EmptySketch title="還沒有會議紀錄" rows={sampleRows} />
      )}
      {notes.length > 0 && (
        <ul className="meeting-line">
          {notes.map((note) => (
            <MeetingRow key={note.id} caseData={caseData} note={note} run={run} savedText={savedRow.textOf(note.id)} />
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
  savedText: string
}

type Sharing = 'link' | 'reminder' | null

function statusText(note: MeetingNote, waitingDays: number): string {
  if (note.status === 'confirmed') {
    return `✓ ${note.confirmedBy} ${formatNearDateTime(note.confirmedAt)} 確認`
  }
  if (note.status === 'draft') {
    return '草稿，還沒傳給業主'
  }
  return [waitingDays > 0 ? `等業主確認 ${waitingDays} 天` : '今天傳給業主，等確認', remindedOnText(note.lastRemindedAt, note.remindCount)].filter(Boolean).join('・')
}

function MeetingRow({ caseData, note, run, savedText }: RowProps) {
  const [editing, setEditing] = useState(false)
  const [sharing, setSharing] = useState<Sharing>(null)
  const draft = note.status === 'draft'
  const confirmed = note.status === 'confirmed'
  const shareable = note.status === 'sent' && note.shareToken !== ''
  const todo = meetingTodo(note, todayInTaipei())
  const sendActions = [
    { label: '提醒業主這一份', onSelect: () => setSharing('reminder') },
    { label: '再傳一次', onSelect: () => setSharing('link') },
  ]
  const { menu, confirm } = useRowMenu({
    subject: note.title,
    bare: true,
    actions: confirmed ? [] : [...(shareable ? sendActions : []), { label: '修改', onSelect: () => setEditing(true) }],
    remove: confirmed ? undefined : { label: note.title, linkSent: note.status === 'sent', onDelete: deleteThenReload(run, () => designApi.deleteMeeting(note.id)) },
  })

  if (editing) {
    return (
      <li className="meeting-line__entry">
        <MeetingForm
          initial={note}
          submitLabel={note.status === 'sent' ? '儲存（需重新傳給業主）' : '儲存'}
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const saved = await run(() => designApi.updateMeeting(note.id, input))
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
    <li id={meetingAnchor(note.id)} className={`meeting-line__entry${confirmed ? ' meeting-line__entry--confirmed' : ''}`}>
      <SavedLine text={savedText} />
      <div className="meeting-line__head">
        <span className="meeting-line__day">{formatNearDate(note.heldOn)}</span>
        {menu}
      </div>
      <h3>{note.title}</h3>
      {note.attendees && <span className="meeting-line__who">{note.attendees}</span>}
      <MeetingBody body={note.body} about={note.title} />
      <span className={`meeting-line__status${confirmed ? ' meeting-line__status--confirmed' : ''}`}>{statusText(note, todo.waitingDays)}</span>
      {draft && (
        <button type="button" className="button button--primary button--small" onClick={() => run(() => designApi.sendMeeting(note.id)).then((sent) => setSharing(sent ? 'link' : null))}>
          傳給業主確認
        </button>
      )}
      {confirm}
      {shareable && sharing === 'link' && <ShareActions reveal token={note.shareToken} message={meetingMessage(caseData, note)} onClose={() => setSharing(null)} />}
      {shareable && sharing === 'reminder' && (
        <ShareActions reveal token={note.shareToken} title="提醒業主確認" message={todoReminderMessage(caseData, todo)} onShared={() => void run(() => api.recordMeetingReminder(note.id))} onClose={() => setSharing(null)} />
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
