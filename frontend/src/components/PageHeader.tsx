import type { ReactNode } from 'react'
import { Link } from 'react-router'
import ReportButton from './report/ReportButton.tsx'

type Props = {
  title: string
  icon?: ReactNode
  backTo?: string
  backState?: object
  actions?: ReactNode
}

function PageHeader({ title, icon, backTo, backState, actions }: Props) {
  return (
    <header className="page-header">
      {backTo && (
        <Link className="page-header__back" to={backTo} state={backState} aria-label="返回">
          ‹
        </Link>
      )}
      {icon}
      <h1>{title}</h1>
      {actions && <div className="page-header__actions">{actions}</div>}
      <ReportButton title={title} />
    </header>
  )
}

export default PageHeader
