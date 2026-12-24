import type { ReactNode } from 'react'

const noticeOrder = ['crewOutdated', 'crewFinishedOutdated', 'clientAsked', 'toReview', 'unsent', 'remindClient', 'changedSinceConfirmed', 'crewHeld', 'gap'] as const

export type NoticeKind = (typeof noticeOrder)[number]

export type SheetNotice = {
  id: string
  kind: NoticeKind
  title: string
  name?: string
  hint?: ReactNode
  details?: { label: string; content: ReactNode; open?: boolean }
  action?: (leads: boolean) => ReactNode
  act?: { label?: string; disabled?: boolean; onSelect: () => void }
  quiet?: boolean
}

export function mostUrgentFirst(notices: SheetNotice[]): SheetNotice[] {
  return [...notices].sort((a, b) => noticeOrder.indexOf(a.kind) - noticeOrder.indexOf(b.kind))
}
