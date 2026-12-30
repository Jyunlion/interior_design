import { type ReactNode, useEffect, useRef, useState } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import type { Appointment, AppointmentInput, Case } from '../../api/types.ts'
import { appointmentMessage, appointmentTitles, appointmentWhen, isFirstAsk, lacksExactPlace, replyStatusText } from '../../lib/appointments.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { sentAtText } from '../../lib/linkOpens.ts'
import { shareUrl } from '../../lib/share.ts'
import ActionBar from '../ActionBar.tsx'
import AwayWarning from '../AwayWarning.tsx'
import AppointmentReplyActions from '../AppointmentReplyActions.tsx'
import AppointmentReplyBadge from '../AppointmentReplyBadge.tsx'
import ErrorText from '../ErrorText.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { type RowKey, useRowEditors } from '../../lib/useRowEditors.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import LineShareLink from '../LineShareLink.tsx'
import RowEditor from '../RowEditor.tsx'
import '../../styles/visits.css'
import SeenBy from '../SeenBy.tsx'
import TakeBackSent from '../TakeBackSent.tsx'
import VisitDayField, { VisitDayChips } from '../VisitDayField.tsx'
import VisitPlaceField from './VisitPlaceField.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { visitsApi } from '../../api/visits.ts'
import { errorMessage } from '../../api/request.ts'
import { appointmentDayLabel, upcomingAppointments } from '../../lib/appointmentDays.ts'

const firstChoices = ['見面', '丈量', '選材', '驗收']

function emptyInput(today: string, title: string): AppointmentInput {
  return { startsOn: today, startsAt: '', title, place: '', note: '', agreed: false }
}

function toInput(appointment: Appointment): AppointmentInput {
  const { startsOn, startsAt, title, place, note, agreed } = appointment
  return { startsOn, startsAt, title, place, note, agreed: agreed && !appointment.moving }
}

type Props = { caseData: Case; asked?: string; onChanged?: () => void; restingBar?: ReactNode }

function ClientAppointments({ caseData, asked = '', onChanged, restingBar }: Props) {
  const bookMeeting = asked === 'meet'
  const moveVisit = Number(asked) || undefined
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [progressToken, setProgressToken] = useState('')
  const rows = useRowEditors(bookMeeting ? 'new' : moveVisit)
  const [firstTitle, setFirstTitle] = useState(bookMeeting ? '見面' : '')
  const isEditing = useLatestCallback(() => rows.anyOpen)
  const [showPast, setShowPast] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<{ text: string } | null>(null)
  const section = useRef<HTMLElement>(null)
  const today = todayInTaipei()

  useEffect(() => (saved && section.current ? revealWhenSettled(section.current) : undefined), [saved])

  const { load, changed } = useFreshLoad(
    caseData.id,
    () => casePageApi.listCaseAppointments(caseData.id),
    (result) => {
      setAppointments(result.appointments)
      setProgressToken(result.progressToken)
    },
    (failure) => setError(errorMessage(failure)),
  )

  useEffect(() => ((bookMeeting || moveVisit) && section.current ? revealWhenSettled(section.current) : undefined), [bookMeeting, moveVisit])

  function reload() {
    void load()
    onChanged?.()
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setSaved(null)
    try {
      await action()
      setError('')
      reload()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  function replaceStored(stored: Appointment) {
    changed()
    setAppointments((current) => current.map((appointment) => (appointment.id === stored.id ? stored : appointment)))
    onChanged?.()
  }

  function markSent(sent: Appointment) {
    changed()
    setAppointments((current) => current.map((appointment) => (appointment.id === sent.id ? { ...appointment, sentAt: new Date().toISOString() } : appointment)))
    void visitsApi.recordAppointmentSent(sent.id).then(replaceStored, () => void load())
  }

  async function save(row: RowKey, verb: string, action: () => Promise<Appointment>): Promise<boolean> {
    return run(async () => {
      const stored = await action()
      rows.close(row)
      if (isEditing()) {
        return
      }
      setShowPast((shown) => shown || stored.startsOn < today)
      setSaved({ text: `${verb} ${appointmentWhen(stored)} ${stored.title}` })
    })
  }

  function openNew(title = '') {
    setFirstTitle(title)
    rows.open('new')
  }

  const upcoming = upcomingAppointments(appointments, today)
  const past = appointments.filter((appointment) => appointment.startsOn < today).reverse()
  const link = progressToken ? shareUrl(progressToken) : ''

  return (
    <section ref={section} className="appointments stack" aria-label="業主到場">
      <div className="row appointments__head">
        <h2 className="section-title">
          業主到場{upcoming.length > 0 && <span className="muted"> {upcoming.length} 個行程</span>}
          <SeenBy who="client" />
        </h2>
        {!rows.isOpen('new') && (
          <button type="button" className="button button--quiet button--small" onClick={() => openNew()}>
            ＋ 新增
          </button>
        )}
      </div>
      <ErrorText message={error} />
      {saved && (
        <p className="notice" role="status">
          {saved.text}
        </p>
      )}
      <RowEditor rows={rows} row="new">
        <AppointmentForm initial={emptyInput(today, firstTitle)} submitLabel="加入行程" submitInBar={restingBar !== undefined} onSubmit={(input) => save('new', '已加入', () => visitsApi.createAppointment(caseData.id, input))} onCancel={() => rows.close('new')} />
      </RowEditor>
      {upcoming.length === 0 && !rows.isOpen('new') && (
        <div className="chip-row" role="group" aria-label="約業主到場">
          {firstChoices.map((title) => (
            <button key={title} type="button" className="chip-link" onClick={() => openNew(title)}>
              ＋ {title}
            </button>
          ))}
        </div>
      )}
      {upcoming.length > 0 && (
        <ul className="group">
          {upcoming.map((appointment) =>
            rows.isOpen(appointment.id) ? (
              <li key={appointment.id} className="group__item">
                <RowEditor rows={rows} row={appointment.id}>
                  <AppointmentForm
                    initial={toInput(appointment)}
                    submitLabel="儲存"
                    replyNotice={appointment.reply !== null}
                    moving={appointment.moving}
                    onSubmit={(input) => save(appointment.id, '已儲存', () => visitsApi.updateAppointment(appointment.id, input))}
                    onCancel={() => rows.close(appointment.id)}
                  />
                </RowEditor>
              </li>
            ) : (
              <AppointmentRow
                key={appointment.id}
                caseData={caseData}
                appointment={appointment}
                today={today}
                link={link}
                leads={appointment === upcoming[0]}
                run={run}
                onSent={() => markSent(appointment)}
                onTakeBack={() => visitsApi.takeBackAppointmentSent(appointment.id).then(replaceStored)}
                onEdit={() => rows.open(appointment.id)}
                onResolved={reload}
              />
            ),
          )}
        </ul>
      )}
      {past.length > 0 && (
        <button type="button" className="button button--quiet button--small" onClick={() => setShowPast(!showPast)}>
          {showPast ? '隱藏已過的行程' : `顯示已過的行程（${past.length}）`}
        </button>
      )}
      {!rows.anyOpen && restingBar}
      {showPast && past.length > 0 && (
        <ul className="group">
          {past.map((appointment) => (
            <PastAppointment key={appointment.id} appointment={appointment} today={today} run={run} onResolved={reload} />
          ))}
        </ul>
      )}
    </section>
  )
}

type Run = (action: () => Promise<unknown>) => Promise<boolean>

function removalOf(appointment: Appointment, run: Run) {
  return {
    label: `行程「${appointment.title}」`,
    consequence: '業主的進度連結也不會再列出。',
    onDelete: deleteThenReload(run, () => visitsApi.deleteAppointment(appointment.id)),
  }
}

type RowProps = { caseData: Case; appointment: Appointment; today: string; link: string; leads: boolean; run: Run; onSent: () => void; onTakeBack: () => Promise<unknown>; onEdit: () => void; onResolved: () => void }

function AppointmentRow({ caseData, appointment, today, link, leads, run, onSent, onTakeBack, onEdit, onResolved }: RowProps) {
  const { menu, confirm } = useRowMenu({ subject: `行程 ${appointment.title}`, actions: [{ label: '修改', onSelect: onEdit }], remove: removalOf(appointment, run) })
  const needsPlace = !appointment.moving && !appointment.place && lacksExactPlace(caseData.address)
  const tone = `button ${leads && !appointment.sentAt ? 'button--line' : 'button--secondary'} button--small`
  return (
    <li className="group__item appointment">
      <AppointmentSummary appointment={appointment} today={today} casePlace={caseData.address} />
      <AppointmentReplyActions appointment={appointment} onResolved={onResolved} />
      {needsPlace && <VisitPlaceField visit={appointment.title} onSave={(place) => run(() => visitsApi.updateAppointment(appointment.id, { ...toInput(appointment), place }))} />}
      <div className="card-foot">
        {appointment.moving ? (
          <button type="button" className={`button ${appointment.reply?.status === 'reschedule' ? 'button--secondary' : 'button--primary'} button--small`} onClick={onEdit}>
            約新時間
          </button>
        ) : (
          <LineShareLink className={tone} message={appointmentMessage(caseData, appointment, link)} onShared={onSent}>
            {isFirstAsk(appointment) ? '傳 LINE 約時間' : '傳 LINE 提醒'}
          </LineShareLink>
        )}
        {appointment.sentAt && !appointment.seenAt && !appointment.reply && <TakeBackSent onTakeBack={onTakeBack} />}
        {menu}
      </div>
      {confirm}
    </li>
  )
}

function PastAppointment({ appointment, today, run, onResolved }: { appointment: Appointment; today: string; run: Run; onResolved: () => void }) {
  const { menu, confirm } = useRowMenu({ subject: `行程 ${appointment.title}`, remove: removalOf(appointment, run) })
  return (
    <li className="group__item appointment appointment--past">
      <AppointmentSummary appointment={appointment} today={today} />
      <AppointmentReplyActions appointment={appointment} onResolved={onResolved} />
      <div className="card-foot">{menu}</div>
      {confirm}
    </li>
  )
}

function AppointmentSummary({ appointment, today, casePlace = '' }: { appointment: Appointment; today: string; casePlace?: string }) {
  const dayLabel = !appointment.moving && appointmentDayLabel(appointment.startsOn, today)
  return (
    <>
      <div className="row">
        <span className="group__title">{appointment.title}</span>
        <span className={dayLabel ? 'text-warning' : 'muted'}>
          {dayLabel && `${dayLabel} `}
          {appointmentWhen(appointment)}
        </span>
      </div>
      {appointment.startsOn >= today && (
        <span>
          <AppointmentReplyBadge appointment={appointment} />
          {appointment.sentAt && (appointment.agreed || appointment.reply) && <span className="muted"> {sentAtText(appointment.sentAt)}</span>}
        </span>
      )}
      {appointment.place && appointment.place !== casePlace && <span className="muted">地點：{appointment.place}</span>}
      {appointment.note && <span className="muted">備註：{appointment.note}</span>}
      {appointment.reply && (
        <p className={`appointment__reply appointment__reply--${appointment.reply.status}`}>
          業主 {appointment.reply.by} {replyStatusText(appointment.reply)}
          {appointment.reply.message && <span className="muted">「{appointment.reply.message}」</span>}
        </p>
      )}
    </>
  )
}

type FormProps = {
  initial: AppointmentInput
  submitLabel: string
  replyNotice?: boolean
  moving?: boolean
  submitInBar?: boolean
  onSubmit: (input: AppointmentInput) => Promise<boolean>
  onCancel: () => void
}

function AppointmentForm({ initial: current, submitLabel, replyNotice = false, moving = false, submitInBar = false, onSubmit, onCancel }: FormProps) {
  const [initial] = useState(current)
  const [input, setInput] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [ticked, setTicked] = useState<boolean | null>(null)
  const sameTime = input.startsOn === initial.startsOn && input.startsAt === initial.startsAt
  const agreed = ticked ?? (initial.agreed && sameTime)
  const set = (patch: Partial<AppointmentInput>) => setInput((current) => ({ ...current, ...patch }))

  async function store(): Promise<boolean> {
    if (!input.title.trim() || !input.startsOn) {
      return false
    }
    setBusy(true)
    const saved = await onSubmit({ ...input, agreed })
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: [input, ticked], what: input.title.trim() ? `業主到場：${input.title.trim()}` : '業主到場', save: store })

  const cancel = (
    <button type="button" className="button button--secondary" onClick={onCancel}>
      取消
    </button>
  )
  const save = (
    <button type="submit" className="button button--primary" disabled={busy || !input.title.trim() || !input.startsOn}>
      {submitLabel}
    </button>
  )

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <div className="todo-add__row" role="group" aria-label="常用行程">
        {appointmentTitles.map((title) => (
          <button
            key={title}
            type="button"
            className={`chip-link${input.title === title ? ' chip-link--active' : ''}`}
            aria-pressed={input.title === title}
            onClick={() => set({ title })}
          >
            {title}
          </button>
        ))}
      </div>
      <label className="field">
        <span>要業主到場做什麼</span>
        <input className="input" maxLength={100} placeholder="例：丈量" value={input.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <VisitDayChips day={input.startsOn} onPick={(startsOn) => set({ startsOn })} />
      <div className="grid-2">
        <VisitDayField label="日期" day={input.startsOn} onPick={(startsOn) => set({ startsOn })} />
        <label className="field">
          <span>時間（選填）</span>
          <input className="input" type="time" value={input.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
        </label>
      </div>
      <AwayWarning day={input.startsOn} />
      {replyNotice && <p className="hint">改日期或時間會清掉業主的回覆，記得再傳 LINE 提醒。</p>}
      {moving && sameTime && <p className="hint">已經告訴業主這個時間要改。談好新的日期就改在上面；還是照原本的時間，就勾「已經跟業主約好了」。</p>}
      {(moving || !(replyNotice && sameTime)) && (
        <label className="checkbox">
          <input type="checkbox" checked={agreed} onChange={(e) => setTicked(e.target.checked)} />
          已經跟業主約好了
        </label>
      )}
      {initial.agreed && !agreed && !sameTime && <p className="hint">時間改了，要再請業主確認；已經講好就勾起來。</p>}
      <label className="field">
        <span>地點（選填，不填就是案場）</span>
        <input className="input" maxLength={200} placeholder="例：冠軍建材台北店" value={input.place} onChange={(e) => set({ place: e.target.value })} />
      </label>
      <label className="field">
        <span>
          給業主的備註（選填）
          <SeenBy who="client" />
        </span>
        <input className="input" maxLength={500} placeholder="例：約 1 小時，請帶印章" value={input.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      {submitInBar ? (
        <ActionBar>
          {cancel}
          {save}
        </ActionBar>
      ) : (
        <div className="button-row button-row--split">
          {cancel}
          {save}
        </div>
      )}
    </form>
  )
}

export default ClientAppointments
