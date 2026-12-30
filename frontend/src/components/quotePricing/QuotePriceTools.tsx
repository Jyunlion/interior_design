import type { DraftItem } from '../../lib/items.ts'
import QuoteCostMarkup from '../QuoteCostMarkup.tsx'
import QuotePriceAdjust from '../QuotePriceAdjust.tsx'

export type PriceTool = 'adjust' | 'markup'

export type QuotePriceToolsProps = { tool: PriceTool | null; drafts: DraftItem[]; onChange: (drafts: DraftItem[]) => void; onClose: () => void }

function QuotePriceTools({ tool, ...rest }: QuotePriceToolsProps) {
  return (
    <>
      <QuotePriceAdjust open={tool === 'adjust'} {...rest} />
      <QuoteCostMarkup open={tool === 'markup'} {...rest} />
    </>
  )
}

export default QuotePriceTools
