import { Link } from 'react-router'
import type { PriorEstimate } from '../../api/types.ts'
import { rangeText } from '../../lib/estimateStatus.ts'

type Props = { estimate: PriorEstimate; quoteTaxRate: number }

function taxNote(estimateTaxRate: number, quoteTaxRate: number): string {
  const own = estimateTaxRate > 0 ? '含稅' : '未稅'
  if (estimateTaxRate === quoteTaxRate) {
    return own
  }
  return `${own}，這份報價${quoteTaxRate > 0 ? '含稅' : '未稅'}`
}

function PriorEstimateNote({ estimate, quoteTaxRate }: Props) {
  return (
    <p className="muted">
      先前傳給您的概算是 {rangeText(estimate.total)}（{taxNote(estimate.taxRate, quoteTaxRate)}），金額以這份報價為準。
      <Link className="no-print" to={`/s/${estimate.token}`}>
        看當時的概算
      </Link>
    </p>
  )
}

export default PriorEstimateNote
