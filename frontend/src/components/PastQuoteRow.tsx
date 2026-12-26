import type { QuoteSource } from '../api/types.ts'
import { houseTypeLabel } from '../lib/clientIntakes.ts'
import { formatNearDate } from '../lib/format.ts'
import Money from './Money.tsx'

function PastQuoteRow({ source, onOpen }: { source: QuoteSource; onOpen: () => void }) {
  const about = [source.areaPing > 0 ? `${source.areaPing} 坪` : '', houseTypeLabel(source.houseType), `${source.finalItemCount || source.itemCount} 項`, formatNearDate(source.createdAt)]
  return (
    <button type="button" className="list__button" onClick={onOpen}>
      <span className="group__main">
        <span className="group__title">{source.caseName}</span>
        <span className="muted">{about.filter(Boolean).join('・')}</span>
      </span>
      <Money amount={source.finalItemCount > 0 ? source.finalTotal : source.total} />
    </button>
  )
}

export default PastQuoteRow
