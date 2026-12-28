import { signedAmount } from '../../lib/budgetGap.ts'
import { formatMoney } from '../../lib/format.ts'
import type { TrialResult, TrialStep } from '../../lib/quoteTrial.ts'
import Money from '../Money.tsx'

const stepNames: Record<TrialStep['kind'], (count: number) => string> = {
  drop: (count) => `拿掉 ${count} 項`,
  later: (count) => `之後再做 ${count} 項`,
  change: (count) => `改數量或單價 ${count} 項`,
  cut: (count) => `整個工種降價 ${count} 項`,
  discount: () => '折讓',
}

function TrialSummary({ result: { before, after, steps }, taxed }: { result: TrialResult; taxed: boolean }) {
  return (
    <section className="trial-summary" aria-label="調了哪些">
      <h2>調了哪些{taxed && <span className="muted">含稅</span>}</h2>
      <dl>
        <div>
          <dt>原本</dt>
          <dd>
            <Money amount={before.total} />
          </dd>
        </div>
        {steps.map(({ kind, count, saved }) => (
          <div key={kind}>
            <dt>{stepNames[kind](count)}</dt>
            <dd>{signedAmount(-saved)}</dd>
          </div>
        ))}
        <div className="trial-summary__total">
          <dt>試算後</dt>
          <dd>{formatMoney(after.total)}</dd>
        </div>
      </dl>
      {steps.some(({ kind }) => kind === 'drop' || kind === 'later') && <p className="hint">拿掉和之後再做的，會寫進報價的「不含這些」，傳出前讓你確認。</p>}
    </section>
  )
}

export default TrialSummary
