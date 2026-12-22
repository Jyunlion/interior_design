import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { needsApi } from '../../api/client.ts'
import type { NeedList } from '../../api/types.ts'
import { needsPath, needsProgressText } from '../../lib/needs.ts'
import StatusBadge from '../StatusBadge.tsx'

function needsBadge({ needs, awaiting, sentAt }: NeedList) {
  if (needs.length === 0) {
    return null
  }
  if (!awaiting) {
    return <StatusBadge status="confirmed" label="業主已確認" />
  }
  return sentAt ? <StatusBadge status="sent" label="等業主確認" /> : <StatusBadge status="draft" label="還沒傳給業主" />
}

function NeedsLink({ caseId, from }: { caseId: number; from: 'proposals' | 'quotes' }) {
  const [list, setList] = useState<NeedList | null>(null)

  useEffect(() => {
    let active = true
    needsApi
      .list(caseId)
      .then((found) => active && setList(Array.isArray(found?.needs) ? found : null))
      .catch(() => active && setList(null))
    return () => {
      active = false
    }
  }, [caseId])

  const toReview = list?.needs.filter((need) => need.needsReview).length ?? 0
  return (
    <Link className="group__link measure-link" to={needsPath(caseId, from)}>
      <span className="group__main">
        <span className="group__title">需求清單 {list && needsBadge(list)}</span>
        <span className="muted">{list && list.needs.length > 0 ? needsProgressText(list.needs) : '業主說過的需求依空間列好，請業主確認'}</span>
        {toReview > 0 && <span className="text-warning">業主補充或寫了備註，{toReview} 項還沒看過</span>}
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default NeedsLink
