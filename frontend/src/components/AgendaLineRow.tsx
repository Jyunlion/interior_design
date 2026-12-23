import { useId } from 'react'
import { Link } from 'react-router'
import type { AgendaLine, AgendaLineInput } from '../api/types.ts'
import { agendaDecisionLimit, lineDetail, lineScreen, withTyped } from '../lib/meetingAgenda.ts'
import { todayInTaipei } from '../lib/format.ts'

type Props = {
  caseId: number
  line: AgendaLine
  open: boolean
  busy: boolean
  onOpen: (open: boolean) => void
  onAnswer: (line: AgendaLine) => void
  onLeave: () => void
  onChange: (change: Partial<AgendaLineInput>) => void
}

function answerText({ outcome, decision }: AgendaLine): string {
  if (outcome === 'later') {
    return decision ? `下次再談：${decision}` : '下次再談'
  }
  return decision || (outcome === 'talked' ? '談過了' : '')
}

function AgendaLineRow({ caseId, line, open, busy, onOpen, onAnswer, onLeave, onChange }: Props) {
  const panelId = useId()
  const screen = lineScreen(caseId, line)
  const detail = lineDetail(line, todayInTaipei())
  const answer = open ? '' : answerText(line)
  const later = line.outcome === 'later'

  function tick(talked: boolean) {
    onAnswer({ ...line, outcome: talked ? 'talked' : '' })
    onOpen(talked)
  }

  return (
    <li className={`agenda-line${line.outcome ? ' agenda-line--answered' : ''}`}>
      <div className="agenda-line__head">
        <label className="agenda-line__tick">
          <input type="checkbox" checked={line.outcome === 'talked'} aria-label={`談過了：${line.title}`} onChange={(event) => tick(event.target.checked)} />
        </label>
        <button type="button" className="agenda-line__open" aria-expanded={open} aria-controls={panelId} onClick={() => onOpen(!open)}>
          <span className="agenda-line__title">{line.title}</span>
          {detail && <span className="muted">{detail}</span>}
          {answer && <span className="agenda-line__answer">{answer}</span>}
        </button>
      </div>
      {open && (
        <div id={panelId} className="agenda-line__panel">
          <label className="field">
            <span>{later ? '下次談之前要做什麼' : '決定了什麼'}</span>
            <input
              className="input"
              enterKeyHint="done"
              maxLength={agendaDecisionLimit}
              value={line.decision}
              onChange={(event) => onAnswer(withTyped(line, event.target.value))}
              onBlur={onLeave}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  onOpen(false)
                }
              }}
            />
          </label>
          <div className="agenda-line__actions">
            <button type="button" className={`chip-link${later ? ' chip-link--active' : ''}`} aria-pressed={later} onClick={() => onAnswer({ ...line, outcome: later ? '' : 'later' })}>
              下次再談
            </button>
            <button type="button" className="chip-link" disabled={busy} onClick={() => onChange({ move: 'first' })}>
              先談
            </button>
            <button type="button" className="chip-link" disabled={busy} onClick={() => onChange({ move: 'last' })}>
              最後談
            </button>
            <button type="button" className="chip-link" disabled={busy} onClick={() => onChange({ dropped: true })}>
              這次不談
            </button>
          </div>
          {screen && (
            <Link className="agenda-line__screen" to={screen.to}>
              {screen.label} ›
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

export default AgendaLineRow
