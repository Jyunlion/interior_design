import type { ReactNode } from 'react'
import '../styles/spec-part.css'

type Props = { name: string; children: ReactNode }

function SpecPart({ name, children }: Props) {
  return (
    <div className="spec-part stack" data-part={name} tabIndex={-1}>
      {children}
    </div>
  )
}

export default SpecPart
