import { useEffect, useState } from 'react'
import type { LinkState, ShareKind } from '../api/types.ts'
import { casePageApi } from '../api/casePage.ts'
import { useRecordedSends, useSentMarks } from './sentLinks.ts'

export type FindOpen = (kind: ShareKind, targetId: number) => LinkState | undefined

export function useLinkOpens(caseId: number): FindOpen {
  const [links, setLinks] = useState<LinkState[] | null>(null)
  const marks = useSentMarks()
  const recorded = useRecordedSends()
  useEffect(() => {
    if (!caseId) {
      return
    }
    casePageApi
      .listLinkStates(caseId)
      .then(setLinks)
      .catch(() => undefined)
  }, [caseId, recorded])
  return (kind, targetId) => {
    if (!links) {
      return undefined
    }
    const link = links.find((other) => other.kind === kind && other.targetId === targetId)
    if (!link) {
      return { kind, targetId, sentAt: null, openCount: 0 }
    }
    const marked = link.token ? marks.get(link.token) : undefined
    return marked === undefined ? link : { ...link, sentAt: marked }
  }
}
