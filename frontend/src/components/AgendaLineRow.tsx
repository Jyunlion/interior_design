import { useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { AgendaLine, AgendaLineInput, AgendaOption, AgendaOutcome } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { agendaDecisionLimit, chosenOption, isDiscussed, isWritten, lineDetail, lineInShort, lineResult, lineScreen, withOutcome, withTyped } from '../lib/meetingAgenda.ts'
import AgendaOptions from './AgendaOptions.tsx'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'

type Props = {
  caseId: number
  line: AgendaLine
  open: boolean
  busy: boolean
  onToggle: (row: Element | null) => void
  onAnswer: (line: AgendaLine) => void
  onLeave: () => void
  onMove: (move: AgendaLineInput['move']) => void
  onDrop: () => void
  onChoose: (optionId: number, chosen: boolean) => Promise<boolean>
  onScreen: () => void
}

const states: { outcome: AgendaOutcome; label: string }[] = [
  { outcome: 'talked', label: '談過了' },
  { outcome: 'later', label: '下次再談' },
]

const mosaicPhotos = 4

function Thumbs({ options }: { options: AgendaOption[] }) {
  const photos = options.flatMap(({ photoIds }) => photoIds.slice(0, 1)).slice(0, mosaicPhotos)
  if (photos.length === 0) {
    return null
  }
  return (
    <span className={`agenda-thumbs agenda-thumbs--${photos.length}`} aria-hidden="true">
      {photos.map((id) => (
        <img key={id} src={thumbUrl(photoUrl(id))} alt="" loading="lazy" />
      ))}
    </span>
  )
}

function AgendaLineRow({ caseId, line, open, busy, onToggle, onAnswer, onLeave, onMove, onDrop, onChoose, onScreen }: Props) {
  const moreId = useId()
  const row = useRef<HTMLLIElement>(null)
  const [more, setMore] = useState(false)
  const screen = lineScreen(caseId, line)
  const today = todayInTaipei()
  const detail = lineDetail(line, today)
  const done = isDiscussed(line)
  const chosen = chosenOption(line)
  const toggle = () => onToggle(row.current)

  function mark(outcome: AgendaOutcome) {
    onAnswer(withOutcome(line, outcome))
    if (isWritten(line) || line.inPersonAt) {
      toggle()
    }
  }

  return (
    <li ref={row} data-open={open || undefined} className={`agenda-line${open ? ' agenda-line--open' : ''}`}>
      <button type="button" className={`agenda-line__head${done && !open ? ' agenda-line__head--done' : ''}`} aria-expanded={open} onClick={toggle}>
        {done && !open && (
          <span className={`agenda-line__mark${line.outcome === 'later' ? ' agenda-line__mark--later' : ''}`} aria-hidden="true">
            {line.outcome === 'later' ? '↷' : '✓'}
          </span>
        )}
        {!open && <Thumbs options={chosen ? [chosen] : done ? [] : (line.options ?? [])} />}
        <span className="agenda-line__text">
          <span className="agenda-line__title">{line.title}</span>
          {!open && <span className="agenda-line__short">{done ? lineResult(line) : lineInShort(line, today)}</span>}
        </span>
        <span className="agenda-line__chevron" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <div className="agenda-line__body">
          {detail && <p className="muted agenda-line__detail">{detail}</p>}
          {(line.options?.length ?? 0) > 0 && <AgendaOptions line={line} busy={busy} onChoose={onChoose} />}
          <label className="field">
            <span>{line.outcome === 'later' ? '下次談之前要做什麼' : chosen ? '還有什麼要記的' : '決定了什麼'}</span>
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
                  if (isWritten(line)) {
                    toggle()
                  }
                }
              }}
            />
          </label>
          <div className="agenda-line__states" role="group" aria-label={line.title}>
            {states.map(({ outcome, label }) => {
              const marked = line.outcome === outcome
              return (
                <button key={outcome} type="button" className={`agenda-line__state${marked ? ' agenda-line__state--chosen' : ''}`} aria-pressed={marked} onClick={() => mark(outcome)}>
                  {marked && <span aria-hidden="true">✓ </span>}
                  {label}
                </button>
              )
            })}
          </div>
          {line.outcome === 'talked' && !isWritten(line) && !chosen && <p className="hint">沒寫的話，會議紀錄會寫「有討論，還沒有決定」。</p>}
          <div className="agenda-line__foot">
            {screen && (
              <Link className="agenda-line__screen" to={screen.to} onClick={onScreen}>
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
              {!isWritten(line) && !line.inPersonAt && (
                <button type="button" className="chip-link" disabled={busy} onClick={onDrop}>
                  這次不談
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

export default AgendaLineRow
