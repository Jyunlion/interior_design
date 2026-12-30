import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  status?: string
  statusTone?: 'done' | 'due'
  notice?: ReactNode
  alone?: boolean
}

function ActionBar({ children, status, statusTone = 'done', notice, alone = false }: Props) {
  return (
    <footer className={alone ? 'action-bar action-bar--alone' : 'action-bar'}>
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
