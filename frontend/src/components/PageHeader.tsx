import type { ReactNode } from 'react'
import { Link } from 'react-router'

type Props = {
  title: string
  backTo?: string
  actions?: ReactNode
}

function PageHeader({ title, backTo, actions }: Props) {
  return (
    <header className="page-header">
      {backTo && (
        <Link className="page-header__back" to={backTo} aria-label="返回">
          ‹
        </Link>
      )}
      <h1>{title}</h1>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  )
}

export default PageHeader
