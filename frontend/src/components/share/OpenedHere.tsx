import { useEffect, useRef, type ReactNode } from 'react'
import { revealHeading } from '../../lib/reveal.ts'

function OpenedHere({ children }: { children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null)
  useEffect(() => revealHeading(place.current), [])
  return (
    <div ref={place} className="stack opened-here" tabIndex={-1}>
      {children}
    </div>
  )
}

export default OpenedHere
