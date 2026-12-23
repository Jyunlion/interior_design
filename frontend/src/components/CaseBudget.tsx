import { Link } from 'react-router'
import type { Case } from '../api/types.ts'
import { pendingChangesText } from '../lib/budgetGap.ts'
import { quotePath } from '../lib/quoteLinks.ts'
import QuoteBudget from './QuoteBudget.tsx'

type Props = {
  caseData: Case
  onShowChanges: () => void
}

function CaseBudget({ caseData, onShowChanges }: Props) {
  const latest = caseData.budgetQuote
  if (!latest) {
    return null
  }
  const { summary } = caseData
  if (summary.confirmedQuoteTotal > 0) {
    return (
      <QuoteBudget
        budget={caseData.budget}
        budgetText={latest.budgetText}
        total={summary.contractTotal}
        quoteLabel="合約（含已簽變更單）"
        note={pendingChangesText(latest.pendingChangeCount ?? 0, summary.pendingChangeTotal)}
        action={
          <button type="button" className="budget-gap__link budget-gap__link--button" onClick={onShowChanges}>
            看變更單 ›
          </button>
        }
      />
    )
  }
  return (
    <QuoteBudget
      budget={caseData.budget}
      budgetText={latest.budgetText}
      total={latest.total}
      quoteLabel={`第 ${latest.version} 版報價${latest.taxRate > 0 ? '（含稅）' : ''}`}
      action={
        <Link className="budget-gap__link" to={quotePath(latest.quoteId, caseData.id)}>
          看這版報價 ›
        </Link>
      }
    />
  )
}

export default CaseBudget
