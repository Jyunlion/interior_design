import { useEffect, useState } from 'react'
import { revealHeading } from '../lib/reveal.ts'

function useIsBelow(target: Element | null): boolean {
  const [below, setBelow] = useState(false)
  useEffect(() => {
    if (!target || typeof IntersectionObserver !== 'function') {
      return
    }
    const observer = new IntersectionObserver((entries) => {
      const { isIntersecting, boundingClientRect } = entries[entries.length - 1]
      setBelow(!isIntersecting && boundingClientRect.top > 0)
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [target])
  return target !== null && below
}

function JumpToCases({ heading, count }: { heading: HTMLElement | null; count: number }) {
  if (!useIsBelow(heading)) {
    return null
  }
  return (
    <button type="button" className="jump-to-cases" onClick={() => revealHeading(heading)}>
      所有案件 <span className="muted">{count}</span> <span aria-hidden="true">↓</span>
    </button>
  )
}

export default JumpToCases
