import { api } from '../api/client.ts'
import type { Quote } from '../api/types.ts'
import type { MessageCase } from '../lib/clientMessages.ts'
import { quoteReminderMessage } from '../lib/clientReminders.ts'
import { shareUrl } from '../lib/share.ts'
import type { Needed } from '../lib/useLoaded.ts'
import DocumentValidity from './DocumentValidity.tsx'

type Props = {
  quote: Quote
  caseData: MessageCase
  needs?: Needed[]
  onUpdated: (quote: Quote) => void
  onReminded: (quote: Quote) => void
  onError: (message: string) => void
}

function QuoteValidity({ quote, caseData, needs, onUpdated, onReminded, onError }: Props) {
  return (
    <DocumentValidity
      name="報價"
      document={quote}
      expiredHint="業主現在不能簽這份報價。確認價格沒變後延長期限，原本的連結就能再簽。"
      reminderMessage={quoteReminderMessage(caseData, quote, shareUrl(quote.shareToken))}
      needs={needs}
      onSave={async (validUntil) => onUpdated(await api.setQuoteValidUntil(quote.id, validUntil))}
      onRemind={async () => onReminded(await api.recordQuoteReminder(quote.id))}
      onError={onError}
    />
  )
}

export default QuoteValidity
