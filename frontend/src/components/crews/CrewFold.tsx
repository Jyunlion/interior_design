import type { ReactNode } from 'react'

type Props = { label: string; title: string; status?: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode }

function CrewFold({ label, title, status, open, onOpenChange, children }: Props) {
  return (
    <section aria-label={label}>
      <details className="crew-drawer" open={open} onToggle={(event) => onOpenChange?.(event.currentTarget.open)}>
        <summary>
          <h3>{title}</h3>
          {status && <span className="crew-drawer__status">{status}</span>}
        </summary>
        <div className="crew-drawer__body stack">{children}</div>
      </details>
    </section>
  )
}

export default CrewFold
