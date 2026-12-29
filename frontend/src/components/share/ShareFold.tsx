import { useState, type ReactNode } from 'react'
import { wholeAmounts } from '../../lib/format.ts'

type Props = { id: string; title: string; detail?: string; meta?: string; metaTone?: 'danger'; defaultOpen?: boolean; open?: boolean; className?: string; before?: ReactNode; children: ReactNode }

function ShareFold({ id, title, detail, meta, metaTone, defaultOpen = false, open = false, className = '', before, children }: Props) {
  const [initiallyOpen] = useState(defaultOpen)
  return (
    <section className={`card share-fold ${className}`.trim()} aria-labelledby={id}>
      {before}
      <details className="share-fold__details" open={initiallyOpen || open || undefined}>
        <summary className="share-fold__summary">
          <h2 id={id} className="share-fold__title">
            {title}
          </h2>
          {meta && <span className={`share-fold__meta${metaTone ? ` share-fold__meta--${metaTone}` : ''}`}>{wholeAmounts(meta)}</span>}
          {detail && <span className="share-fold__detail">{detail}</span>}
        </summary>
        <div className="stack share-fold__body">{children}</div>
      </details>
    </section>
  )
}

export default ShareFold
