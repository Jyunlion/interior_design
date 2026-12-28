import type { ReactNode } from 'react'

const stripes = Array.from({ length: 27 }, (_, index) => `M${index * 40} 0h20l-20 20h-20z`).join('')

function WarningTape() {
  return (
    <svg className="wall-tape" viewBox="0 0 1040 20" aria-hidden="true" focusable="false">
      <path d={stripes} />
    </svg>
  )
}

function SheetHead({ title, place, aside }: { title: string; place: string; aside?: ReactNode }) {
  return (
    <header className="wall-head">
      <WarningTape />
      <div className="wall-head__names">
        <h2>{title}</h2>
        <div className="wall-head__aside">
          {place && <strong>{place}</strong>}
          {aside}
        </div>
      </div>
    </header>
  )
}

export default SheetHead
