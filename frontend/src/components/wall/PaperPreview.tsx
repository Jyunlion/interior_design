import { useLayoutEffect, useRef, type ReactNode } from 'react'

const paperWidth = (210 / 25.4) * 96

function PaperPreview({ children, unfinished = false }: { children: ReactNode; unfinished?: boolean }) {
  const desk = useRef<HTMLDivElement>(null)
  const papers = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!desk.current || !('ResizeObserver' in window)) {
      return
    }
    const scale = new ResizeObserver(([{ contentRect }]) => {
      papers.current?.style.setProperty('--paper-scale', String(Math.min(1, contentRect.width / paperWidth)))
    })
    scale.observe(desk.current)
    return () => scale.disconnect()
  }, [])

  return (
    <div ref={desk} className={`wall-preview${unfinished ? ' no-print' : ''}`}>
      <div ref={papers} className="wall-preview__papers">
        {children}
      </div>
    </div>
  )
}

export default PaperPreview
