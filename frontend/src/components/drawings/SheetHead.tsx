import type { MouseEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

type Props = { caseId: number; title: string; place?: string; children?: ReactNode }

function SheetHead({ caseId, title, place, children }: Props) {
  const navigate = useNavigate()
  const fromCabinet = (useLocation().state as { fromCabinet?: boolean } | null)?.fromCabinet === true

  function goBack(event: MouseEvent) {
    if (fromCabinet && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      void navigate(-1)
    }
  }

  return (
    <header className="page-header sheet-head">
      <Link className="page-header__back" to={`/cases/${caseId}?tab=documents`} aria-label="返回" onClick={goBack}>
        ‹
      </Link>
      <h1>{title}</h1>
      {place && <span className="sheet-head__place">{place}</span>}
      {children}
    </header>
  )
}

export default SheetHead
