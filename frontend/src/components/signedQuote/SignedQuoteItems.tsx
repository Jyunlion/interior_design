import type { Quote } from '../../api/types.ts'
import QuoteItems from '../share/QuoteItems.tsx'
import '../../styles/quote-book.css'

function SignedQuoteItems({ quote }: { quote: Quote }) {
  return <QuoteItems token="" items={quote.items} samples={[]} onOpenPhoto={() => undefined} bySpace={false} sharesFirst total={quote.total} discount={quote.discount} designCredit={quote.designCredit} tax={quote.tax} />
}

export default SignedQuoteItems
