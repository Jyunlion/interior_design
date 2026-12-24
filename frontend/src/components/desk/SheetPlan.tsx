import { useState } from 'react'
import { Link } from 'react-router'
import { planImageUrl, plansApi } from '../../api/plans.ts'
import type { DrawingPlan, PlanPin } from '../../api/types.ts'
import { drawingWithMost, pinsPath } from '../../lib/planPins.ts'
import { usePlanSpots } from '../../lib/planSpots.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import type { RowEditors } from '../../lib/useRowEditors.ts'
import PlanStage from '../plan/PlanStage.tsx'
import '../../styles/plan.css'
import '../../styles/sheet-plan.css'

export type SheetPlanProps = { caseId: number; kind: 'outlet' | 'cabinet'; rows: Pick<RowEditors, 'isOpen'>; onOpen: (itemId: number) => void }

function SheetPlan(props: SheetPlanProps) {
  const spots = usePlanSpots()
  const groupId = spots ? drawingWithMost(spots, props.kind) : undefined
  return groupId ? <PinnedDrawing key={groupId} {...props} groupId={groupId} /> : null
}

function PinnedDrawing({ caseId, kind, rows, onOpen, groupId }: SheetPlanProps & { groupId: number }) {
  const [plan, setPlan] = useState<DrawingPlan | null>(null)
  useFreshLoad(groupId, () => plansApi.plan(caseId, groupId), setPlan, () => setPlan(null))
  if (!plan?.image) {
    return null
  }
  const marks = plan.marks.filter((mark) => mark.kind === kind)
  const openMark = marks.find(({ itemId }) => itemId !== undefined && rows.isOpen(itemId))
  const openFirst = ([pin]: PlanPin[]) => pin?.itemId && onOpen(pin.itemId)
  return (
    <section className="sheet-plan" aria-label={`${plan.title}上的位置`}>
      <div className="sheet-plan__head">
        <h2>{plan.title}</h2>
        <Link to={pinsPath(caseId, groupId)}>改圖釘</Link>
      </div>
      <div className="plan-view sheet-plan__view">
        <PlanStage
          key={plan.image}
          src={planImageUrl(plan.documentId, plan.image)}
          label={`${plan.title}，${marks.length} 個圖釘。點圖釘打開那一列；方向鍵移動，加減鍵縮放。`}
          marks={marks}
          selected={openMark?.id}
          onPins={openFirst}
        />
      </div>
    </section>
  )
}

export default SheetPlan
