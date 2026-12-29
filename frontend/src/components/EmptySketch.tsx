import type { ReactNode } from 'react'
import '../styles/empty-sketch.css'

export type SketchRow = { name: string; detail?: string; end?: string; done?: boolean }

type Props = { title: string; rows?: SketchRow[]; children?: ReactNode; action?: ReactNode }

function EmptySketch({ title, rows = [], children, action }: Props) {
  return (
    <div className="empty-sketch">
      <p className="empty-sketch__title">{title}</p>
      {action}
      <div className="empty-sketch__sample" aria-hidden="true">
        <span className="empty-sketch__tag">會像這樣</span>
        {children}
        {rows.map((row) => (
          <div key={`${row.name}${row.detail}`} className="empty-sketch__row">
            {row.done !== undefined && <span className={`empty-sketch__mark${row.done ? ' empty-sketch__mark--done' : ''}`} />}
            <span className="empty-sketch__what">
              <span className="empty-sketch__name">{row.name}</span>
              {row.detail && <span>{row.detail}</span>}
            </span>
            {row.end && <span className="empty-sketch__end">{row.end}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

export default EmptySketch
