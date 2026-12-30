import { formatMoney } from '../../lib/format.ts'
import { draftMargin, type DraftItem } from '../../lib/items.ts'
import { grossMargin } from '../../lib/profitDrop.ts'

function marginText(rows: DraftItem[]): { text: string; title: string; loss: boolean } | null {
  const { revenue, cost, missingCost } = draftMargin(rows)
  if (cost <= 0 || revenue <= 0) {
    return null
  }
  const { amount, percent } = grossMargin(revenue, cost)
  return { text: `${missingCost > 0 ? '最多 ' : ''}${percent}%`, title: `毛利${missingCost > 0 ? '最多' : ''} ${formatMoney(amount)}`, loss: amount < 0 }
}

function MarginCell({ rows }: { rows: DraftItem[] }) {
  const margin = marginText(rows)
  return (
    <td className={margin?.loss ? 'items-grid__margin no-print text-danger' : 'items-grid__margin no-print'} title={margin?.title}>
      {margin?.text}
    </td>
  )
}

export default MarginCell
