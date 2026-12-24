import type { CrewPayeeSuggestion } from '../../api/types.ts'

type Props = { candidates: CrewPayeeSuggestion[]; busy: boolean; onAdd: (candidate: CrewPayeeSuggestion) => void }

function PayeeCandidates({ candidates, busy, onAdd }: Props) {
  return (
    <section className="card stack" aria-label="支出裡的付款對象">
      <h2 className="section-title">
        支出裡的付款對象 <span className="muted">還沒在通訊錄</span>
      </h2>
      <p className="hint">如果是通訊錄裡某位師傅的另一個叫法，到那位師傅的頁面設為別名。</p>
      <ul className="group">
        {candidates.map((candidate) => (
          <li key={candidate.payee} className="group__item row">
            <span className="group__main">
              <span className="group__title">{candidate.payee}</span>
              <span className="muted">{[`${candidate.count} 筆支出`, candidate.trades.join('、')].filter(Boolean).join('・')}</span>
            </span>
            <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`把${candidate.payee}加入通訊錄`} onClick={() => onAdd(candidate)}>
              加入
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default PayeeCandidates
