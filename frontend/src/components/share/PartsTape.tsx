import type { ReactNode } from 'react'
import '../../styles/installment-tape.css'

export type TapePart = { key: string; look: 'done' | 'tentative' | 'due' | 'later'; name: string; size: number; value: ReactNode; strong?: boolean }

function PartsTape({ parts }: { parts: TapePart[] }) {
  return (
    <>
      <div className="statement-tape__bar" aria-hidden="true">
        {parts.map(({ key, look, size }) => size > 0 && <span key={key} className={`statement-tape__part statement-tape__part--${look}`} style={{ flexGrow: size }} />)}
      </div>
      <dl className="tape-legend">
        {parts.map(({ key, look, name, value, strong }) => (
          <div key={key} className={strong ? 'statement-tape__unpaid' : undefined}>
            <dt>
              <span className={`stage-swatch stage-swatch--${look}`} aria-hidden="true" />
              {name}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

export default PartsTape
