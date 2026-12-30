import type { Quote } from '../../api/types.ts'
import ItemsTable from '../ItemsTable.tsx'

function PlainQuoteItems({ quote }: { quote: Quote }) {
  return <ItemsTable items={quote.items} total={quote.total} discount={quote.discount} designCredit={quote.designCredit} tax={quote.tax} />
}

export default PlainQuoteItems
