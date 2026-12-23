import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { type DocumentPlace, documentState, openedKey, useProgressVisit } from '../../lib/progressVisit.ts'

type Props = { token: string; from?: DocumentPlace; asking?: boolean; className?: string; children: ReactNode }

function DocumentLink({ token, from = 'record', asking = false, className, children }: Props) {
  const visit = useProgressVisit()
  const location = useLocation()
  const navigate = useNavigate()
  const opened = openedKey(from, token)

  function rememberPlace() {
    if (visit.here) {
      void navigate(location, { replace: true, state: { opened } })
    }
  }

  return (
    <Link className={className} to={`/s/${token}`} state={documentState(visit, asking)} replace={Boolean(visit.token) && !visit.here} data-opened={visit.here ? opened : undefined} onClick={rememberPlace}>
      {children}
    </Link>
  )
}

export default DocumentLink
