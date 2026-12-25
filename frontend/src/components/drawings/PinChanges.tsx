import type { CrewPinChange, EarlierPins } from '../../api/types.ts'
import { changeVerbs } from '../../lib/pinChanges.ts'
import { kindLabel } from '../../lib/planKinds.ts'
import { changeName } from '../../lib/sheetPins.ts'
import PlanMark from '../plan/PlanMark.tsx'

type Props = { since: number; pins?: EarlierPins; failed: boolean; selected: number; onRetry: () => void; onPick: (change: CrewPinChange) => void }

function PinChanges({ since, pins, failed, selected, onRetry, onPick }: Props) {
  if (failed) {
    return (
      <p role="alert">
        圖釘的差別讀不到。{' '}
        <button type="button" className="button button--secondary button--small" onClick={onRetry}>
          再試一次
        </button>
      </p>
    )
  }
  if (!pins) {
    return null
  }
  if (!pins.known) {
    return <p className="muted">第 {since} 版沒有留下當時的圖釘，只能比較圖面。</p>
  }
  if (pins.changes.length === 0) {
    return <p className="muted">圖釘和第 {since} 版一樣。</p>
  }
  return (
    <section className="pin-changes" aria-label="圖釘的差別">
      <h2>圖釘改了 {pins.changes.length} 個</h2>
      <ul className="plan-rows">
        {pins.changes.map((change) => (
          <li key={change.pinId}>
            <button type="button" className="plan-row" aria-pressed={change.pinId === selected} onClick={() => onPick(change)}>
              <strong className="pin-changes__verb">{changeVerbs[change.change]}</strong>
              <PlanMark kind={change.kind} number={change.number} />
              <span className="plan-row__text">
                <span className="plan-row__title">{changeName(change)}</span>
                <span className="muted">{kindLabel(change.kind)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default PinChanges
