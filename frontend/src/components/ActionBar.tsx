import type { ReactNode } from 'react'

function ActionBar({ children }: { children: ReactNode }) {
  return (
    <footer className="action-bar">
      <div className="action-bar__inner">{children}</div>
    </footer>
  )
}

export default ActionBar
