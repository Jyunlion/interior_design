import type { ReactNode } from 'react'

type Props = { title: ReactNode; children?: ReactNode; about: string; actions?: ReactNode; onForget?: () => void; busy?: boolean }

function CheckRow({ title, children, about, actions, onForget, busy }: Props) {
  return (
    <li className="quote-check__row">
      <p className="quote-check__what">{title}</p>
      {children}
      <div className="quote-check__actions">
        {actions}
        {onForget && (
          <button type="button" className="button button--quiet button--small" aria-label={`這案不用再提：${about}`} disabled={busy} onClick={onForget}>
            這案不用再提
          </button>
        )}
      </div>
    </li>
  )
}

export default CheckRow
