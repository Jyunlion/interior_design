import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import { costsNote, tradesNote } from './studioParts.ts'

export type OverviewRow = 'workStandards' | 'photoLists' | 'careGuides' | 'todoTemplates' | 'stopNotices' | 'costs' | 'calendar'

const sources: Record<OverviewRow, () => Promise<string>> = {
  workStandards: () => api.listWorkStandards().then(tradesNote),
  photoLists: () => api.listPhotoLists().then(tradesNote),
  careGuides: () => api.listCareGuides().then(tradesNote),
  todoTemplates: () => api.listTodoTemplates().then(({ length }) => (length ? `${length} 份` : '還沒有內容')),
  stopNotices: () => api.listStopNotices().then(({ length }) => (length ? `${length} 則` : '還沒有公告')),
  costs: () => api.studioCosts().then(({ monthlyTotal }) => costsNote(monthlyTotal)),
  calendar: () => api.getCalendarFeed().then(({ token }) => (token ? '已產生訂閱網址' : '還沒訂閱')),
}

export function useStudioOverview(): Partial<Record<OverviewRow, string>> {
  const [notes, setNotes] = useState<Partial<Record<OverviewRow, string>>>({})
  useEffect(() => {
    let current = true
    for (const row of Object.keys(sources) as OverviewRow[]) {
      sources[row]().then(
        (note) => current && setNotes((known) => ({ ...known, [row]: note })),
        () => undefined,
      )
    }
    return () => {
      current = false
    }
  }, [])
  return notes
}
