import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sharedPlanImageUrl } from '../../api/plans.ts'
import type { CaseDocument, PlanPin, PlanPinKind, SharedPlan } from '../../api/types.ts'
import { planEntries, signedWithoutPins } from '../../lib/planPins.ts'
import PlanFacts from './PlanFacts.tsx'
import PlanLayers from './PlanLayers.tsx'
import PlanRows from './PlanRows.tsx'
import PlanSheet from './PlanSheet.tsx'
import PlanStage, { type PlanStageHandle } from './PlanStage.tsx'
import '../../styles/plan.css'

type Props = { token: string; drawing: Pick<CaseDocument, 'title' | 'version'> & Partial<Pick<CaseDocument, 'approval'>>; plan: SharedPlan; changed?: number[]; onClose: () => void }

function SharedPlanViewer({ token, drawing, plan, changed = [], onClose }: Props) {
  const [hidden, setHidden] = useState<PlanPinKind[]>([])
  const [opened, setOpened] = useState<number[] | null>(changed.length > 0 ? changed : null)
  const dialog = useRef<HTMLDivElement>(null)
  const stage = useRef<PlanStageHandle>(null)
  const entries = planEntries(plan.marks, plan.items)
  const listed = opened && entries.filter(({ pin }) => opened.includes(pin.id))
  const card = listed?.length === 1 ? listed[0] : undefined

  useEffect(() => {
    const before = document.activeElement
    const behind = document.getElementById('root')
    dialog.current?.focus()
    document.documentElement.classList.add('plan-over')
    behind?.setAttribute('inert', '')
    return () => {
      document.documentElement.classList.remove('plan-over')
      behind?.removeAttribute('inert')
      if (before instanceof HTMLElement) {
        before.focus({ preventScroll: true })
      }
    }
  }, [])

  function open(pin: PlanPin) {
    setHidden((kinds) => kinds.filter((kind) => kind !== pin.kind))
    setOpened([pin.id])
    stage.current?.show(pin)
  }

  return createPortal(
    <div
      ref={dialog}
      className="plan-view plan-view--over"
      role="dialog"
      aria-modal="true"
      aria-label={`${drawing.title}標示的位置`}
      tabIndex={-1}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <header className="plan-top">
        <h2>{drawing.title}</h2>
        <span className="badge">第 {drawing.version} 版</span>
        <button type="button" className="button button--secondary button--small" onClick={onClose}>
          關閉圖面
        </button>
      </header>
      {drawing.approval?.confirmedAt && <p className="plan-signed">{signedWithoutPins}</p>}
      <PlanLayers marks={plan.marks} hidden={hidden} onToggle={(kind) => setHidden((kinds) => (kinds.includes(kind) ? kinds.filter((other) => other !== kind) : [...kinds, kind]))} />
      <PlanStage
        ref={stage}
        src={sharedPlanImageUrl(token, plan.documentId, plan.image)}
        label={`${drawing.title}，${plan.marks.length} 個圖釘。方向鍵移動，加減鍵縮放。`}
        marks={plan.marks.filter(({ kind }) => !hidden.includes(kind))}
        selected={card?.pin.id}
        fresh={changed}
        onPins={(pins) => setOpened(pins.map(({ id }) => id))}
        onEmpty={() => setOpened(null)}
      />
      <div className="plan-panel">
        {card ? (
          <PlanSheet key={card.pin.id} label={`${card.pin.number} 號圖釘`} heading={<PlanFacts {...card} />} onClose={() => setOpened(null)}>
            {null}
          </PlanSheet>
        ) : listed ? (
          <PlanSheet label="圖釘清單" heading={<h2>{opened === changed ? `改過的 ${listed.length} 個` : `這裡有 ${listed.length} 個`}</h2>} onClose={() => setOpened(null)}>
            <PlanRows entries={listed} onOpen={({ pin }) => open(pin)} />
          </PlanSheet>
        ) : (
          <div className="plan-bar">
            <button type="button" className="button button--secondary" onClick={() => setOpened(plan.marks.map(({ id }) => id))}>
              清單（{plan.marks.length}）
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

export default SharedPlanViewer
