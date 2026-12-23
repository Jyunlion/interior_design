import type { ReactNode } from 'react'
import '../styles/home-fold.css'

type Props = { label: string; title: string; meta?: string; line?: string; children: ReactNode }

function HomeFold({ label, title, meta, line, children }: Props) {
  return (
    <section aria-label={label}>
      <details className="home-fold">
        <summary className="home-fold__summary">
          <span className="group__main">
            <h2 className="home-fold__title">
              {title} {meta && <span className="home-fold__meta">{meta}</span>}
            </h2>
            {line && <span className="home-fold__line">{line}</span>}
          </span>
        </summary>
        <div className="home-fold__body stack">{children}</div>
      </details>
    </section>
  )
}

export default HomeFold
