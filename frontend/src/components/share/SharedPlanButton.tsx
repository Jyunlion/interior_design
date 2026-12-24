import { Suspense, useState } from 'react'
import type { CaseDocument, SharedPlan } from '../../api/types.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import '../../styles/shared-plan.css'

const SharedPlanViewer = lazyPage(() => import('../plan/SharedPlanViewer.tsx'))

type Props = { token: string; drawing: Pick<CaseDocument, 'id' | 'title' | 'version'> & Partial<Pick<CaseDocument, 'approval'>>; plans?: SharedPlan[]; changed?: number[] }

function SharedPlanButton({ token, drawing, plans = [], changed }: Props) {
  const [open, setOpen] = useState(false)
  const plan = plans.find(({ documentId }) => documentId === drawing.id)
  if (!plan) {
    return null
  }
  const text = changed ? '在圖上看改了哪裡' : `看標示的位置（${plan.marks.length}）`
  return (
    <>
      <button type="button" className="button button--secondary button--small shared-plan-button" aria-label={`${text}：${drawing.title}`} onClick={() => setOpen(true)}>
        {text}
      </button>
      {open && (
        <Suspense fallback={<p className="muted">載入中…</p>}>
          <SharedPlanViewer token={token} drawing={drawing} plan={plan} changed={changed} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}

export default SharedPlanButton
