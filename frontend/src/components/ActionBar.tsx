import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  status?: string
  notice?: ReactNode
}

function ActionBar({ children, status, notice }: Props) {
  return (
    <footer className="action-bar">
      {notice}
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
