import { useId, useState } from 'react'
import { Link } from 'react-router'
import type { AgendaLine, AgendaLineInput, AgendaOutcome } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { agendaDecisionLimit, lineDetail, lineScreen, withTyped } from '../lib/meetingAgenda.ts'

type Props = {
  caseId: number
  line: AgendaLine
  busy: boolean
  onAnswer: (line: AgendaLine) => void
  onLeave: () => void
  onMove: (move: AgendaLineInput['move']) => void
  onDrop: () => void
}

const states: { outcome: AgendaOutcome; label: string }[] = [
  { outcome: 'talked', label: '談過了' },
  { outcome: 'later', label: '下次再談' },
]

function AgendaLineRow({ caseId, line, busy, onAnswer, onLeave, onMove, onDrop }: Props) {
  const moreId = useId()
  const [more, setMore] = useState(false)
  const screen = lineScreen(caseId, line)
  const detail = lineDetail(line, todayInTaipei())

  return (
    <li className="agenda-line">
      <span className="agenda-line__title">{line.title}</span>
      {detail && <span className="muted">{detail}</span>}
      <div className="agenda-line__states" role="group" aria-label={line.title}>
        {states.map(({ outcome, label }) => {
          const chosen = line.outcome === outcome
          return (
            <button key={outcome} type="button" className={`agenda-line__state${chosen ? ' agenda-line__state--chosen' : ''}`} aria-pressed={chosen} onClick={() => onAnswer({ ...line, outcome: chosen ? '' : outcome })}>
              {chosen && <span aria-hidden="true">✓ </span>}
              {label}
            </button>
          )
        })}
      </div>
      <label className="field">
        <span>{line.outcome === 'later' ? '下次談之前要做什麼' : '決定了什麼'}</span>
        <input
          className="input"
          enterKeyHint="done"
          maxLength={agendaDecisionLimit}
          value={line.decision}
          onChange={(event) => onAnswer(withTyped(line, event.target.value))}
          onBlur={onLeave}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.currentTarget.blur()
            }
          }}
        />
      </label>
      {line.outcome === 'talked' && !line.decision.trim() && <p className="hint">沒寫的話，會議紀錄會寫「有討論，還沒有決定」。</p>}
      <div className="agenda-line__foot">
        {screen && (
          <Link className="agenda-line__screen" to={screen.to}>
            {screen.label} ›
          </Link>
        )}
        <button type="button" className="agenda-line__more" aria-expanded={more} aria-controls={moreId} aria-label={`調整：${line.title}`} onClick={() => setMore(!more)}>
          調整 {more ? '▴' : '▾'}
        </button>
      </div>
      {more && (
        <div id={moreId} className="agenda-line__actions">
          <button type="button" className="chip-link" disabled={busy} onClick={() => onMove('first')}>
            先談
          </button>
          <button type="button" className="chip-link" disabled={busy} onClick={() => onMove('last')}>
            最後談
          </button>
          <button type="button" className="chip-link" disabled={busy} onClick={onDrop}>
            這次不談
          </button>
        </div>
      )}
    </li>
  )
}

export default AgendaLineRow
