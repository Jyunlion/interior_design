import { useEffect, useRef, type ReactNode } from 'react'
import { revealWhenSettled } from '../../lib/reveal.ts'
import '../../styles/paste-box.css'

function PasteBox({ className, children }: { className: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!box.current) {
      return undefined
    }
    box.current.focus({ preventScroll: true })
    return revealWhenSettled(box.current)
  }, [])

  return (
    <section ref={box} tabIndex={-1} className={`${className} paste-box`} aria-label="貼上師傅傳的報價">
      {children}
    </section>
  )
}

export default PasteBox
