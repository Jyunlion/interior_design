import { type FormEvent, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import type { AgendaLine } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import AgendaLineRow from '../components/AgendaLineRow.tsx'
import AgendaShare from '../components/AgendaShare.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { meetingAnchor } from '../lib/agendaPath.ts'
import { todayInTaipei } from '../lib/format.ts'
import { agendaBackPath, agendaEdit, agendaTitleLimit, agendaWhen, lineScreen, talkedCount } from '../lib/meetingAgenda.ts'
import { formatPlanDay } from '../lib/plannedDates.ts'
import { useMeetingAgenda } from '../lib/useMeetingAgenda.ts'
import '../styles/meeting-agenda.css'

function AddLine({ busy, onAdd }: { busy: boolean; onAdd: (title: string) => Promise<boolean> }) {
  const [title, setTitle] = useState('')
  const field = useRef<HTMLInputElement>(null)

  async function add(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) {
      field.current?.focus()
      return
    }
    if (await onAdd(title)) {
      setTitle('')
      field.current?.focus()
    }
  }

  return (
    <form className="agenda-add" onSubmit={(event) => void add(event)}>
      <input ref={field} className="input" aria-label="自己加一件" placeholder="自己加一件，例：沙發要不要換" maxLength={agendaTitleLimit} value={title} onChange={(event) => setTitle(event.target.value)} />
      <button type="submit" className="button button--secondary" disabled={busy}>
        加入
      </button>
    </form>
  )
}

type SideProps = { caseId: number; line: AgendaLine; label: string; busy: boolean; onBack: () => void }

function SideLine({ caseId, line, label, busy, onBack }: SideProps) {
  const screen = lineScreen(caseId, line)
  return (
    <li className="agenda-side">
      <span className="agenda-side__text">
        <span>{line.title}</span>
        {line.decision && <span className="muted">{line.decision}</span>}
        {screen && (
          <Link className="agenda-line__screen" to={screen.to}>
            {screen.label} ›
          </Link>
        )}
      </span>
      <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`${label}：${line.title}`} onClick={onBack}>
        {label}
      </button>
    </li>
  )
}

function MeetingAgendaPage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { caseData, agenda, error, busy, answer, flush, save, add, createMeeting } = useMeetingAgenda(caseId)
  const [openKey, setOpenKey] = useState('')
  const [sharing, setSharing] = useState(false)

  const header = <PageHeader title="這次要談的" backTo={agendaBackPath(params, caseId)} />
  if (!caseData || !agenda) {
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

  const { lines, dropped, talked, next, lastMeeting } = agenda
  const answered = talkedCount(lines)
  const putBack = (line: AgendaLine) => () => void save(agendaEdit(line, { outcome: '', decision: '' }))
  return (
    <main className="page page--with-bar">
      {header}
      <p className="muted">{[caseData.name, agendaWhen(next, todayInTaipei()), next?.title].filter(Boolean).join('・')}</p>
      <ErrorText message={error} />
      {lastMeeting && (
        <details className="agenda-fold">
          <summary>
            上次 {formatPlanDay(lastMeeting.heldOn)}「{lastMeeting.title}」
          </summary>
          <p className="pre-wrap">{lastMeeting.body}</p>
        </details>
      )}
      {lines.length === 0 && <p className="empty">沒有等業主決定的事。</p>}
      {lines.length > 0 && (
        <ul className="group" aria-label="這次要談的">
          {lines.map((line) => (
            <AgendaLineRow
              key={line.key}
              caseId={caseId}
              line={line}
              open={openKey === line.key}
              busy={busy}
              onOpen={(open) => setOpenKey(open ? line.key : '')}
              onAnswer={answer}
              onLeave={() => void flush()}
              onChange={(change) => {
                setOpenKey('')
                void save(agendaEdit(line, change))
              }}
            />
          ))}
        </ul>
      )}
      <AddLine busy={busy} onAdd={add} />
      {talked.length > 0 && (
        <section className="stack" aria-labelledby="agenda-talked">
          <h2 id="agenda-talked" className="section-title">
            上次談過，還沒定案
          </h2>
          <ul className="group">
            {talked.map((line) => (
              <SideLine key={line.key} caseId={caseId} line={line} label="這次再談" busy={busy} onBack={putBack(line)} />
            ))}
          </ul>
        </section>
      )}
      {dropped.length > 0 && (
        <details className="agenda-fold">
          <summary>這次不談 {dropped.length} 件</summary>
          <ul className="group">
            {dropped.map((line) => (
              <SideLine key={line.key} caseId={caseId} line={line} label="放回來" busy={busy} onBack={putBack(line)} />
            ))}
          </ul>
        </details>
      )}
      {sharing && <AgendaShare caseData={caseData} agenda={agenda} onClose={() => setSharing(false)} />}
      <ActionBar>
        <button type="button" className="button button--secondary" disabled={lines.length === 0 || sharing} onClick={() => setSharing(true)}>
          先傳給業主
        </button>
        {answered > 0 && (
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void writeMinutes()}>
            整理成會議紀錄
          </button>
        )}
      </ActionBar>
    </main>
  )
}

export default MeetingAgendaPage
