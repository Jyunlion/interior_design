import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  status?: string
}

function ActionBar({ children, status }: Props) {
  return (
    <footer className="action-bar">
      {status !== undefined && (
        <p className="action-bar__status" role="status">
          {status}
        </p>
      )}
      <div className="action-bar__inner">{children}</div>
    </footer>
  )
}

export default ActionBar
