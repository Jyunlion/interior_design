import { useEffect, useState } from 'react'
import { outletsApi } from '../api/client.ts'
import { countOutlets, type OutletCount } from './outletQuote.ts'

export function useOutletCounts(caseId: number): OutletCount[] | null {
  const [counts, setCounts] = useState<OutletCount[] | null>(null)

  useEffect(() => {
    if (caseId === 0) {
      return
    }
    let active = true
    outletsApi
      .list(caseId)
      .then(({ outlets }) => active && Array.isArray(outlets) && setCounts(countOutlets(outlets)))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [caseId])

  return counts
}
