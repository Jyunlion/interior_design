import type { EstimateRange } from '../api/types.ts'
import { budgetText as budgetVerdict } from '../lib/estimates.ts'
import { unbrokenMoney } from '../lib/format.ts'
import '../styles/estimate.css'
import { rangeText } from '../lib/estimateStatus.ts'

type Props = { total: EstimateRange; taxRate: number; budget: number; budgetText: string }

function EstimateBudget({ total, taxRate, budget, budgetText }: Props) {
  const verdict = budgetVerdict(budget, total)
  return (
    <section className={`estimate-budget${verdict?.over ? ' estimate-budget--over' : ''}`} aria-label="概算範圍與業主預算">
      <p>
        概算{taxRate > 0 ? '（含稅）' : '（未稅）'} <strong>{total.high > 0 ? rangeText(total) : '還沒填金額'}</strong>
      </p>
      <p>
        業主預算 {budget > 0 ? unbrokenMoney(budget) : '沒填'}
        {verdict && <strong className="estimate-budget__verdict">{verdict.text}</strong>}
      </p>
      {budgetText && <p className="muted">業主在需求調查填「{budgetText}」</p>}
    </section>
  )
}

export default EstimateBudget
