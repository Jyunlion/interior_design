import type { ReactNode } from 'react'

type Props = { id: string; title: string; meta?: string; className?: string; before?: ReactNode; children: ReactNode }

function ShareFold({ id, title, meta, className = '', before, children }: Props) {
  return (
    <section className={`card share-fold ${className}`.trim()} aria-labelledby={id}>
      {before}
      <details className="share-fold__details">
        <summary className="share-fold__summary">
          <h2 id={id} className="share-fold__title">
            {title}
          </h2>
          {meta && <span className="share-fold__meta">{meta}</span>}
        </summary>
        <div className="stack share-fold__body">{children}</div>
      </details>
    </section>
  )
}

export default ShareFold
