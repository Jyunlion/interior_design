import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { finalDesignApi } from '../../api/client.ts'
import { finalRow } from '../../lib/finalDesign.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { finalPath, type ListEntry } from '../../lib/listEntry.ts'

function FinalDesignLink({ caseId, from }: { caseId: number; from: ListEntry }) {
  const [row, setRow] = useState({ title: '定案總覽', detail: '載入中…' })

  useEffect(() => {
    let active = true
    finalDesignApi
      .get(caseId)
      .then((design) => finalRow(design, todayInTaipei()))
      .catch(() => ({ title: '定案總覽', detail: '還沒定的、開關插座表和櫃體表都在這裡' }))
      .then((found) => active && setRow(found))
    return () => {
      active = false
    }
  }, [caseId])

  return (
    <Link className="group__link measure-link" to={finalPath(caseId, from)}>
      <span className="group__main">
        <span className="group__title">{row.title}</span>
        <span className="muted">{row.detail}</span>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default FinalDesignLink
