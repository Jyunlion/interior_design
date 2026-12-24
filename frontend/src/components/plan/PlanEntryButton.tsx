import { Link } from 'react-router'
import type { CaseDocument } from '../../api/types.ts'
import { pinsPath } from '../../lib/planPins.ts'
import { usePlanSpots } from '../../lib/planSpots.ts'

function PlanEntryButton({ document }: { document: Pick<CaseDocument, 'caseId' | 'groupId' | 'title'> }) {
  const drawing = usePlanSpots()?.drawings.find(({ groupId }) => groupId === document.groupId)
  const text = `${drawing?.unchecked ? '核對圖釘' : '標位置'}${drawing?.pins ? `（${drawing.pins}）` : ''}`
  return (
    <Link className="button button--secondary button--small" to={pinsPath(document.caseId, document.groupId)} aria-label={`${text}：${document.title}`}>
      {text}
    </Link>
  )
}

export default PlanEntryButton
