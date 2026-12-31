import { useEffect, useState } from 'react'
import { awayOn } from './awayDays.ts'
import { formatDayRange } from './dateText.ts'
import { todayInTaipei } from './format.ts'
import { api } from '../api/client.ts'
import { checksNote, costsNote, tradesNote } from './studioParts.ts'
import { casePageApi } from '../api/casePage.ts'
import { problemReportsApi } from '../api/problemReports.ts'
import { reportsApi } from '../api/reports.ts'
import { studioApi } from '../api/studio.ts'
import type { DayRange, ProblemReport } from '../api/types.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

export type OverviewState = { text: string; used: boolean }

export type OverviewRow = 'workStandards' | 'takeOverChecks' | 'leaveChecks' | 'photoLists' | 'careGuides' | 'todoTemplates' | 'stopNotices' | 'daysAway' | 'costs' | 'calendar' | 'problemReports'

function nextAway(periods: DayRange[], today: string): DayRange | undefined {
  return awayOn(periods, today) ?? periods.filter(({ startsOn }) => startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0]
}

type Example = { example: boolean }

const ownIn = (templates: Example[]) => templates.some(({ example }) => !example)

function templatesState<T extends Example>(note: (templates: T[]) => string): (templates: T[]) => OverviewState {
  return (templates) => ({ text: note(templates), used: ownIn(templates) })
}

const counted = (count: number, unit: string, none: string): OverviewState => ({ text: count ? `${count} ${unit}` : none, used: count > 0 })

async function todoTemplatesState(): Promise<OverviewState> {
  const [templates, { todoTemplates }] = await Promise.all([casePageApi.listTodoTemplates(), reportsApi.featuresInUse()])
  return { ...counted(templates.length, '份', '還沒有內容'), used: todoTemplates }
}

async function daysAwayState(): Promise<OverviewState> {
  const periods = await api.listAwayPeriods()
  const next = nextAway(periods, todayInTaipei())
  return { text: next ? formatDayRange(next.startsOn, next.endsOn) : '沒有', used: periods.length > 0 }
}

function problemReportsState(reports: ProblemReport[]): OverviewState {
  const open = reports.filter(({ resolvedAt }) => !resolvedAt).length
  return { text: open ? `${open} 則還沒處理` : reports.length ? '都處理好了' : '還沒有回報', used: reports.length > 0 }
}

const sources: Record<OverviewRow, () => Promise<OverviewState>> = {
  workStandards: () => casePageApi.listWorkStandards().then(templatesState(tradesNote)),
  takeOverChecks: () => listTemplatesApi.listTakeOverChecks().then(templatesState(tradesNote)),
  leaveChecks: () => listTemplatesApi.listLeaveChecks().then(templatesState(checksNote)),
  photoLists: () => casePageApi.listPhotoLists().then(templatesState(tradesNote)),
  careGuides: () => listTemplatesApi.listCareGuides().then(templatesState(tradesNote)),
  todoTemplates: todoTemplatesState,
  stopNotices: () => api.listStopNotices().then(({ length }) => counted(length, '則', '還沒有公告')),
  daysAway: daysAwayState,
  costs: () => reportsApi.studioCosts().then(({ monthlyTotal, costs }) => ({ text: costsNote(monthlyTotal), used: costs.length > 0 })),
  problemReports: () => problemReportsApi.list().then(problemReportsState),
  calendar: () => studioApi.getCalendarFeed().then(({ token }) => ({ text: token ? '已產生訂閱網址' : '還沒訂閱', used: token !== '' })),
}

const unreadable: OverviewState = { text: '', used: true }

export type StudioOverview = Record<OverviewRow, OverviewState>

export function useStudioOverview(): StudioOverview | null {
  const [overview, setOverview] = useState<StudioOverview | null>(null)
  useEffect(() => {
    let current = true
    const rows = Object.keys(sources) as OverviewRow[]
    const reads = rows.map(async (row) => [row, await sources[row]().catch(() => unreadable)] as const)
    void Promise.all(reads).then((states) => current && setOverview(Object.fromEntries(states) as StudioOverview))
    return () => {
      current = false
    }
  }, [])
  return overview
}
