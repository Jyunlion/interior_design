import { Link } from 'react-router'
import type { CaseDocument } from '../../api/types.ts'
import { pinsPath } from '../../lib/planPins.ts'
import { usePlanSpots } from '../../lib/planSpots.ts'

type Props = { document: Pick<CaseDocument, 'caseId' | 'groupId' | 'title'>; className?: string }

function PlanEntryButton({ document, className = 'button button--secondary' }: Props) {
  const drawing = usePlanSpots()?.drawings.find(({ groupId }) => groupId === document.groupId)
  const text = `${drawing?.unchecked ? '核對圖釘' : '標位置'}${drawing?.pins ? `（${drawing.pins}）` : ''}`
  return (
    <Link className={className} to={pinsPath(document.caseId, document.groupId)} aria-label={`${text}：${document.title}`}>
      {text}
    </Link>
  )
}

export default PlanEntryButton
