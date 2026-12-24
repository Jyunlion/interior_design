import { useEffect, useRef, type ReactNode } from 'react'
import { revealWhenSettled } from '../lib/reveal.ts'
import '../styles/list-cards.css'

function OpenedForm({ label, children }: { label: string; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!area.current) {
      return undefined
    }
    area.current.focus({ preventScroll: true })
    return revealWhenSettled(area.current)
  }, [])

  return (
    <div ref={area} tabIndex={-1} role="group" aria-label={label} className="opened-form stack">
      {children}
    </div>
  )
}

export default OpenedForm
