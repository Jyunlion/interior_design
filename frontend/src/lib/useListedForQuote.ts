import { useEffect, useState } from 'react'
import type { ListedForQuote, QuoteList } from './listQuote.ts'

export function useListedForQuote(list: QuoteList, caseId: number): ListedForQuote | null {
  const [listed, setListed] = useState<ListedForQuote | null>(null)

  useEffect(() => {
    if (caseId === 0) {
      return
    }
    let active = true
    list
      .load(caseId)
      .then((found) => active && setListed(found))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [list, caseId])

  return listed
}
