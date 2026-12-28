import { useEffect, useState } from 'react'
import { awayOn } from './awayDays.ts'
import { formatDayRange } from './dateText.ts'
import { todayInTaipei } from './format.ts'
import { api } from '../api/client.ts'
import { checksNote, costsNote, tradesNote } from './studioParts.ts'
import { casePageApi } from '../api/casePage.ts'
import { reportsApi } from '../api/reports.ts'
import { studioApi } from '../api/studio.ts'
import type { DayRange } from '../api/types.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

export type OverviewRow = 'workStandards' | 'takeOverChecks' | 'leaveChecks' | 'photoLists' | 'careGuides' | 'todoTemplates' | 'stopNotices' | 'daysAway' | 'costs' | 'calendar'

function daysAwayNote(periods: DayRange[], today: string): string {
  const next = awayOn(periods, today) ?? periods.filter(({ startsOn }) => startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0]
  return next ? formatDayRange(next.startsOn, next.endsOn) : '沒有'
}

const sources: Record<OverviewRow, () => Promise<string>> = {
  workStandards: () => casePageApi.listWorkStandards().then(tradesNote),
  takeOverChecks: () => listTemplatesApi.listTakeOverChecks().then(tradesNote),
  leaveChecks: () => listTemplatesApi.listLeaveChecks().then(checksNote),
  photoLists: () => casePageApi.listPhotoLists().then(tradesNote),
  careGuides: () => listTemplatesApi.listCareGuides().then(tradesNote),
  todoTemplates: () => casePageApi.listTodoTemplates().then(({ length }) => (length ? `${length} 份` : '還沒有內容')),
  stopNotices: () => api.listStopNotices().then(({ length }) => (length ? `${length} 則` : '還沒有公告')),
  daysAway: () => api.listAwayPeriods().then((periods) => daysAwayNote(periods, todayInTaipei())),
  costs: () => reportsApi.studioCosts().then(({ monthlyTotal }) => costsNote(monthlyTotal)),
  calendar: () => studioApi.getCalendarFeed().then(({ token }) => (token ? '已產生訂閱網址' : '還沒訂閱')),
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
