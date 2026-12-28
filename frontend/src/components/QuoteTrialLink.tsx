import { Link } from 'react-router'
import { loadLocalTrial, trialTouched } from '../lib/quoteTrialDraft.ts'

function QuoteTrialLink({ quoteId, to }: { quoteId: number; to: string }) {
  const kept = loadLocalTrial(quoteId)
  return (
    <Link className="button button--secondary button--block" to={to}>
      {kept && trialTouched(kept) ? '接著試算預算' : '試算到預算內'}
    </Link>
  )
}

export default QuoteTrialLink
