import { useEffect, useState } from 'react'
import type { LinkOpen, ShareKind } from '../api/types.ts'
import { casePageApi } from '../api/casePage.ts'

export type FindOpen = (kind: ShareKind, targetId: number) => LinkOpen | undefined

export function useLinkOpens(caseId: number): FindOpen {
  const [opens, setOpens] = useState<LinkOpen[]>([])
  useEffect(() => {
    if (!caseId) {
      return
    }
    casePageApi
      .listLinkOpens(caseId)
      .then(setOpens)
      .catch(() => setOpens([]))
  }, [caseId])
  return (kind, targetId) => opens.find((open) => open.kind === kind && open.targetId === targetId)
}
