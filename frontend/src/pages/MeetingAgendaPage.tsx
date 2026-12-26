import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import ActionBar from '../components/ActionBar.tsx'
import AgendaPicker from '../components/AgendaPicker.tsx'
import AgendaShare from '../components/AgendaShare.tsx'
import AgendaSamples from '../components/borrowed/AgendaSamples.tsx'
import AgendaTalk from '../components/AgendaTalk.tsx'
import ErrorText from '../components/ErrorText.tsx'
import FirstMeetingQuestionsLink from '../components/FirstMeetingQuestionsLink.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { meetingAnchor } from '../lib/agendaPath.ts'
import { todayInTaipei } from '../lib/format.ts'
import { type AgendaView, agendaBackPath, agendaEdit, agendaTitleLimit, agendaWhen, askedAgendaView, firstAgendaView, isDiscussed } from '../lib/meetingAgenda.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'
import { useMeetingAgenda } from '../lib/useMeetingAgenda.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import '../styles/meeting-agenda.css'

function AddLine({ busy, onAdd }: { busy: boolean; onAdd: (title: string) => Promise<boolean> }) {
  const [title, setTitle] = useState('')
  const field = useRef<HTMLInputElement>(null)

  async function add(): Promise<boolean> {
    if (!title.trim()) {
      field.current?.focus()
      return false
    }
    const added = await onAdd(title)
    if (added) {
      setTitle('')
      field.current?.focus()
    }
    return added
  }

  const { form, submit } = useKeepTyping({ value: title.trim(), what: title.trim(), save: add })

  return (
    <form ref={form} className="agenda-add" onSubmit={submit}>
      <input ref={field} className="input" aria-label="自己加一件" placeholder="自己加一件，例：沙發要不要換" maxLength={agendaTitleLimit} value={title} onChange={(event) => setTitle(event.target.value)} />
      <button type="submit" className="button button--secondary" disabled={busy}>
        加入
      </button>
    </form>
  )
}

function MeetingAgendaPage() {
  const caseId = Number(useParams().caseId)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { caseData, agenda, changes, error, busy, start, answer, flush, pick, save, choose, add, createMeeting } = useMeetingAgenda(caseId)
  const [needsAnswer, setNeedsAnswer] = useState(false)
  const [sharing, setSharing] = useState(false)

  const [landing, setLanding] = useState<AgendaView | null>(null)

  if (agenda && !landing) {
    setLanding(firstAgendaView(agenda.lines))
  }

  const view = askedAgendaView(params) ?? landing
  const recording = agenda !== null && view === 'record'

  useEffect(() => {
    if (recording) {
      start().catch(() => undefined)
    }
  }, [recording, start])

  const header = <PageHeader title="這次要談的" backTo={agendaBackPath(params, caseId)} />
  if (!caseData || !agenda || !view) {
    return (
      <main className="page">
        {header}
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  async function writeMinutes() {
    const note = await createMeeting()
    if (note) {
      void navigate(`/cases/${caseId}?tab=meetings#${meetingAnchor(note.id)}`, { replace: true })
    }
  }

  const { lines, next, lastMeeting } = agenda
  const picked = lines.filter((line) => line.picked)
  const discussed = changes.length > 0 || picked.some(isDiscussed)
  const tellable = picked.some(({ outcome }) => outcome !== 'talked')

  function show(chosen: AgendaView) {
    void flush()
    setNeedsAnswer(false)
    setParams((current) => new URLSearchParams([...[...current].filter(([key]) => key !== 'view'), ['view', chosen]]), { replace: true })
    window.scrollTo({ top: 0 })
  }

  function finish() {
    if (discussed) {
      void writeMinutes()
      return
    }
    show('record')
    setNeedsAnswer(true)
  }

  const views: { key: AgendaView; label: string }[] = [
    { key: 'pick', label: '挑要談的' },
    { key: 'record', label: `開會時記（${picked.length}）` },
  ]
  return (
    <main className="page page--with-bar">
      {header}
      <p className="muted">{[caseData.name, agendaWhen(next, todayInTaipei()), next?.title].filter(Boolean).join('・')}</p>
      <div className="segmented agenda-views" role="group" aria-label="會前與開會時">
        {views.map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={view === key} className={`segmented__option${view === key ? ' segmented__option--active' : ''}`} onClick={() => show(key)}>
            {label}
          </button>
        ))}
      </div>
      <ErrorText message={error} />
      {needsAnswer && view === 'record' && !discussed && picked.length > 0 && (
        <p className="notice" role="status">
          先在談過的事按「談過了」，再按「整理成會議紀錄」。
        </p>
      )}
      <AgendaSamples samples={agenda.samples ?? []} caseId={caseId} />
      {agenda.firstMeeting && <FirstMeetingQuestionsLink caseId={caseId} from="agenda" />}
      {lastMeeting && (
        <details className="agenda-fold">
          <summary>
            上次 {formatPlanDay(lastMeeting.heldOn)}「{lastMeeting.title}」
          </summary>
          <p className="pre-wrap">{lastMeeting.body}</p>
        </details>
      )}
      {view === 'pick' && !(agenda.firstMeeting && lines.length === 0) && <AgendaPicker lines={lines} busy={busy} onPick={pick} />}
      {view === 'record' && picked.length === 0 && (
        <div className="empty stack">
          <p>還沒有要談的事。先挑幾件，或在下面自己加。</p>
          <button type="button" className="button button--secondary" onClick={() => show('pick')}>
            挑要談的
          </button>
        </div>
      )}
      {view === 'record' && picked.length > 0 && (
        <AgendaTalk
          caseId={caseId}
          lines={picked}
          busy={busy}
          onAnswer={answer}
          onLeave={() => void flush()}
          onMove={(line, move) => void save(agendaEdit(line, { move }))}
          onDrop={(line) => pick([line], false)}
          onChoose={choose}
        />
      )}
      {view === 'record' && changes.length > 0 && (
        <details className="agenda-changes">
          <summary>
            <span>
              這次改了 {changes.length} 項<span className="muted">會寫進會議紀錄</span>
            </span>
          </summary>
          <ul>
            {changes.map((change, index) => (
              <li key={`${index}-${change}`}>{change}</li>
            ))}
          </ul>
        </details>
      )}
      <AddLine busy={busy} onAdd={add} />
      {sharing && <AgendaShare caseData={caseData} next={next} lines={picked} onClose={() => setSharing(false)} />}
      <ActionBar>
        <button type="button" className={`button button--${view === 'pick' ? 'primary' : 'secondary'}`} disabled={!tellable || sharing} onClick={() => setSharing(true)}>
          先傳給業主
        </button>
        <button type="button" className={`button button--${view === 'pick' ? 'secondary' : 'primary'}`} disabled={busy} onClick={finish}>
          整理成會議紀錄
        </button>
      </ActionBar>
    </main>
  )
}

export default MeetingAgendaPage
