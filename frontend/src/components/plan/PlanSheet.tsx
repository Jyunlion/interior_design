import { type ReactNode, useEffect, useRef } from 'react'

type Props = { label: string; children: ReactNode; onClose: () => void; closeLabel?: string; heading?: ReactNode }

function PlanSheet({ label, children, onClose, closeLabel = '關閉', heading }: Props) {
  const sheet = useRef<HTMLElement>(null)

  useEffect(() => {
    const view = sheet.current?.closest('.plan-view')
    sheet.current?.focus({ preventScroll: true })
    return () => view?.querySelector<HTMLElement>('[role="application"]')?.focus({ preventScroll: true })
  }, [])

  return (
    <section
      ref={sheet}
      className="plan-sheet"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="plan-sheet__head">
        <div className="plan-sheet__heading">{heading}</div>
        <button type="button" className="button button--quiet button--small" onClick={onClose}>
          {closeLabel}
        </button>
      </div>
      {children}
    </section>
  )
}

export default PlanSheet
