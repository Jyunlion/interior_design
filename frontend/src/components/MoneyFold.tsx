import type { ReactNode } from 'react'
import '../styles/money-fold.css'
import Money from './Money.tsx'

type Props = {
  title: string
  count?: number
  unit?: string
  total?: number
  hint?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: ReactNode
}

function MoneyFold({ title, count = 0, unit = '筆', total, hint, open, onOpenChange, children }: Props) {
  return (
    <details className="money-fold" open={open} onToggle={(event) => onOpenChange?.(event.currentTarget.open)}>
      <summary className="money-fold__summary">
        <h2 className="money-fold__title">{title}</h2>
        {count > 0 && (
          <span className="money-fold__count">
            {count} {unit}
            {total !== undefined && (
              <>
                ・<Money amount={total} />
              </>
            )}
          </span>
        )}
      </summary>
      <div className="stack">
        {hint && <p className="hint">{hint}</p>}
        {children}
      </div>
    </details>
  )
}

export default MoneyFold
