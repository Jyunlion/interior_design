import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  status?: string
  statusTone?: 'done' | 'due'
  notice?: ReactNode
}

function ActionBar({ children, status, statusTone = 'done', notice }: Props) {
  return (
    <footer className="action-bar">
      {notice}
      {status !== undefined && (
        <p className={statusTone === 'due' ? 'action-bar__status action-bar__status--due' : 'action-bar__status'} role="status">
          {status}
        </p>
      )}
      <div className="action-bar__inner">{children}</div>
    </footer>
  )
}

export default ActionBar
