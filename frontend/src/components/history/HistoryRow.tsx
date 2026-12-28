import { Link } from 'react-router'
import type { CaseEvent } from '../../api/caseHistory.ts'
import { documentPath, followUpText, hasProof, historyTerms, linesFirst, signatureSource } from '../../lib/caseHistory.ts'
import { formatDateTime, formatMoney } from '../../lib/format.ts'
import Marked from './Marked.tsx'

const linesOnRow = 2

type Props = { event: CaseEvent; caseId: number; query: string; onOpen: (event: CaseEvent) => void }

function noteLabel({ kind }: CaseEvent): string {
  if (kind === 'phone_agreed') {
    return '講好的：'
  }
  return kind.startsWith('date') || kind === 'crew_done' || kind === 'taken_over' ? '師傅寫：' : '你寫的原因：'
}

function RowBody({ event, query }: Pick<Props, 'event' | 'query'>) {
  const terms = historyTerms(query)
  const { found } = linesFirst(event, query)
  const notes = [event.detail, followUpText(event)].filter(Boolean)
  return (
    <span className="history-row__body">
      <span className="history-row__who">
        <span className="history-row__time">{formatDateTime(event.at).split(' ')[1]}</span> <Marked text={[event.who, event.crewName !== event.who && event.crewName].filter(Boolean).join(' ')} terms={terms} />
      </span>
      <span className="history-row__what">
        <span>
          <Marked text={event.what} terms={terms} />
        </span>
        {event.amount !== undefined && <span className="history-row__amount">{formatMoney(event.amount)}</span>}
      </span>
      {notes.map((note) => (
        <span key={note} className="muted">
          <Marked text={note ?? ''} terms={terms} />
        </span>
      ))}
      {found.slice(0, linesOnRow).map(({ text }) => (
        <span key={text} className="history-row__found">
          <Marked text={text} terms={terms} />
        </span>
      ))}
      {found.length > linesOnRow && <span className="muted">還有 {found.length - linesOnRow} 項符合</span>}
      {event.privateNote && (
        <span className="muted">
          {noteLabel(event)}
          <Marked text={event.privateNote} terms={terms} />
        </span>
      )}
      {event.later && <span className="text-warning">{event.later}</span>}
      {event.unknown && <span className="history-row__unknown">{event.unknown}</span>}
    </span>
  )
}

function HistoryRow({ event, caseId, query, onOpen }: Props) {
  const signature = signatureSource(event)
  const chevron = (
    <span className="chevron" aria-hidden="true">
      ›
    </span>
  )
  if (hasProof(event)) {
    return (
      <li className={event.kind === 'refused' ? 'history-row history-row--refused' : event.kind === 'in_person' ? 'history-row' : 'history-row history-row--agreed'}>
        <button type="button" className="list__button" onClick={() => onOpen(event)}>
          <RowBody event={event} query={query} />
          {signature ? <img className="history-row__signature" src={signature} alt="有簽名" loading="lazy" width={84} height={40} /> : chevron}
        </button>
      </li>
    )
  }
  const path = documentPath(event, caseId)
  return (
    <li className="history-row">
      {path ? (
        <Link className="group__link" to={path}>
          <RowBody event={event} query={query} />
          {chevron}
        </Link>
      ) : (
        <div className="group__link">
          <RowBody event={event} query={query} />
        </div>
      )}
    </li>
  )
}

export default HistoryRow
