import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { editedSinceSent, listStatus, type SharedListState } from '../../lib/clientList.ts'
import StatusBadge from '../StatusBadge.tsx'

export type ListOverview = { list: SharedListState; items: { needsReview: boolean }[]; summary: string }

type Props = { caseId: number; to: string; title: string; about: string; load: (caseId: number) => Promise<ListOverview>; onlyStarted?: boolean }

function ClientListLink({ caseId, to, title, about, load, onlyStarted }: Props) {
  const [found, setFound] = useState<ListOverview | null>(null)

  useEffect(() => {
    let active = true
    load(caseId)
      .then((overview) => active && setFound(overview))
      .catch(() => active && setFound(null))
    return () => {
      active = false
    }
  }, [caseId, load])

  const started = found && (found.items.length > 0 || editedSinceSent(found.list))
  const toReview = found?.items.filter((item) => item.needsReview).length ?? 0
  if (onlyStarted && !started) {
    return null
  }
  return (
    <Link className="group__link measure-link" to={to}>
      <span className="group__main">
        <span className="group__title">
          {title} {started && <StatusBadge {...listStatus(found.list)} />}
        </span>
        <span className="muted">{started ? found.summary : about}</span>
        {toReview > 0 && <span className="text-warning">業主補充或寫了備註，{toReview} 項還沒看過</span>}
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default ClientListLink
