import { useState, type ReactNode } from 'react'
import { wholeAmounts } from '../../lib/format.ts'

export type FoldTone = 'stop' | 'revising' | 'part' | 'todo'

type Props = { id: string; title: string; detail?: string; meta?: string; metaTone?: FoldTone; changed?: boolean; icon?: ReactNode; defaultOpen?: boolean; open?: boolean; className?: string; before?: ReactNode; children: ReactNode }

function ShareFold({ id, title, detail, meta, metaTone, changed, icon, defaultOpen = false, open = false, className = '', before, children }: Props) {
  const [initiallyOpen] = useState(defaultOpen)
  const heading = (
    <>
      <h2 id={id} className="share-fold__title">
        {title}
      </h2>
      {meta && <span className={`share-fold__meta${metaTone ? ` share-fold__meta--${metaTone}` : ''}`}>{wholeAmounts(meta)}</span>}
      {(changed || detail) && (
        <span className="share-fold__detail">
          {changed && <strong className="share-fold__changed">有改動</strong>}
          {detail}
        </span>
      )}
    </>
  )
  return (
    <section className={`card share-fold ${className}`.trim()} aria-labelledby={id}>
      {before}
      <details className="share-fold__details" open={initiallyOpen || open || undefined}>
        <summary className="share-fold__summary">
          {icon}
          {icon ? <div className="share-fold__text">{heading}</div> : heading}
        </summary>
        <div className="stack share-fold__body">{children}</div>
      </details>
    </section>
  )
}

export default ShareFold
