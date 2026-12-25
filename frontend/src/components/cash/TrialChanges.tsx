import { Link } from 'react-router'
import type { CashFlowMode } from '../../lib/cashFlow.ts'
import { changeText, type TrialChange, type TrialEntry, type TrialResult } from '../../lib/cashTrial.ts'
import type { UndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import Money from '../Money.tsx'
import UndoNotice from '../UndoNotice.tsx'

type Props = { result: TrialResult; removal: UndoableRemoval<TrialChange>; mode: CashFlowMode; onOpen: (entry: TrialEntry) => void }

function TrialChanges({ result: { flow, changed }, removal, mode, onOpen }: Props) {
  if (changed.length === 0 && !removal.removedLabel) {
    return null
  }
  return (
    <section className="stack trial-changes" aria-label="試算改了什麼">
      {changed.length > 0 && <h2 className="section-title">改了 {changed.length} 筆</h2>}
      <UndoNotice removal={removal} />
      {changed.length > 0 && (
        <ul className="group">
          {changed.map(({ change, ...entry }) => (
            <li key={entry.key}>
              <button type="button" className="group__link" onClick={() => onOpen({ ...entry, change })}>
                <span className="group__main">
                  <span className="group__title">{entry.title}</span>
                  <span className="muted">{changeText(entry, flow, mode)}</span>
                </span>
                <span className={entry.item.direction === 'in' ? 'cash-in' : 'cash-out'}>
                  {entry.item.direction === 'in' ? '+' : '−'}
                  <Money amount={entry.amount} />
                </span>
              </button>
              <div className="trial-changes__next">
                {entry.lead && (
                  <Link to={entry.lead.to} aria-label={`${entry.lead.label}：${entry.title}`}>
                    {entry.lead.label} ›
                  </Link>
                )}
                {change && (
                  <button type="button" className="button button--quiet button--small" aria-label={`拿掉 ${entry.title}`} onClick={() => removal.remove(change, entry.title)}>
                    拿掉
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default TrialChanges
