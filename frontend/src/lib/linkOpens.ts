import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { LinkOpen, ShareKind } from '../api/types.ts'
import { formatShortDateTime } from './format.ts'

export function openedLabel(open: LinkOpen | undefined): string {
  if (!open) {
    return '業主還沒開啟連結'
  }
  const times = open.openCount > 1 ? `，共開了 ${open.openCount} 次` : ''
  return `業主 ${formatShortDateTime(open.firstOpenedAt)} 已讀${times}`
}

export type FindOpen = (kind: ShareKind, targetId: number) => LinkOpen | undefined

export function useLinkOpens(caseId: number): FindOpen {
  const [opens, setOpens] = useState<LinkOpen[]>([])
  useEffect(() => {
    api
      .listLinkOpens(caseId)
      .then(setOpens)
      .catch(() => setOpens([]))
  }, [caseId])
  return (kind, targetId) => opens.find((open) => open.kind === kind && open.targetId === targetId)
}
