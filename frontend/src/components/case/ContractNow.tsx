import type { CaseSummary } from '../../api/types.ts'
import { signedAmount } from '../../lib/budgetGap.ts'
import { tapeRatio } from '../../lib/format.ts'
import Money from '../Money.tsx'
import '../../styles/quote-change.css'

function ContractNow({ summary }: { summary: CaseSummary }) {
  const { confirmedQuoteTotal: quoted, approvedChangeTotal: changed, pendingChangeTotal: pending, contractTotal } = summary
  if (!(contractTotal > 0)) {
    return null
  }
  const scale = Math.max(quoted, contractTotal, contractTotal + pending)
  const share = (amount: number) => `${tapeRatio(amount, scale) * 100}%`
  return (
    <section className="contract-now" aria-label="目前合約">
      <p className="contract-now__total">
        <span>目前合約</span>
        <Money amount={contractTotal} />
      </p>
      {(changed !== 0 || pending !== 0) && (
        <>
          <div className="tape__track contract-now__tape" aria-hidden="true">
            {pending > 0 && <div className="contract-now__pending" style={{ width: share(contractTotal + pending) }} />}
            <div className="tape__fill" style={{ width: share(contractTotal) }} />
            <div className="tape__ticks" />
            <span className="tape__mark" style={{ left: share(quoted) }} />
          </div>
          <p className="contract-now__parts">
            <span>
              原報價 <Money amount={quoted} />
            </span>
            {changed !== 0 && (
              <span>
                已簽變更 <span className="money">{signedAmount(changed)}</span>
              </span>
            )}
            {pending !== 0 && (
              <span className="contract-now__waiting">
                等業主簽 <span className="money">{signedAmount(pending)}</span>
              </span>
            )}
          </p>
        </>
      )}
    </section>
  )
}

export default ContractNow
