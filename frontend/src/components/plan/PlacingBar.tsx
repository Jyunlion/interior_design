import type { ReactNode } from 'react'
import type { PlanPinKind } from '../../api/types.ts'
import PlanMark from './PlanMark.tsx'

type Props = { title?: string; detail?: string; kind?: PlanPinKind; placed: boolean; children: ReactNode; onCancel: () => void; onMiddle: () => void }

function PlacingBar({ title, detail, kind, placed, children, onCancel, onMiddle }: Props) {
  return (
    <div className="plan-placing">
      <p role="status">
        {kind && <PlanMark kind={kind} />}
        <span>
          {title && <strong>{title}</strong>}
          {detail && <span className="muted">{detail}</span>}
          {placed ? '拖曳圖釘微調位置' : '點一下圖上的位置'}
        </span>
      </p>
      <div className="plan-bar">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        {placed ? (
          children
        ) : (
          <button type="button" className="button button--secondary" onClick={onMiddle}>
            放在畫面中間
          </button>
        )}
      </div>
    </div>
  )
}

export default PlacingBar
