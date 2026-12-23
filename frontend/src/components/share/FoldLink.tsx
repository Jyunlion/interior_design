import type { ReactNode } from 'react'
import { openFold } from '../../lib/openFold.ts'

function FoldLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a
      className={className}
      href={`#${to}`}
      onClick={(event) => {
        event.preventDefault()
        openFold(to)
      }}
    >
      {children}
    </a>
  )
}

export default FoldLink
