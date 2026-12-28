import { api } from '../api/client.ts'
import type { Appointment, Case, ClientTodo, CrewAssignment, SiteLog, WeeklyReport, WeeklyReports } from '../api/types.ts'
import { weeklyReportsApi } from '../api/weeklyReports.ts'
import { withoutPassedDays } from './passedDays.ts'
import { draftPhotosOf, weeklyDraft, type WeekFacts } from './weeklyDraft.ts'
import { casePageApi } from '../api/casePage.ts'
import { addDays } from './dateText.ts'

export type WeekDesk = { caseData: Case; logs: SiteLog[]; assignments: CrewAssignment[]; todos: ClientTodo[]; appointments: Appointment[]; progressToken: string; weekly: WeeklyReports }

const justSentDays = 3

export async function openWeekDesk(caseId: number): Promise<WeekDesk> {
  const [caseData, logs, assignments, todos, { appointments, progressToken }, weekly] = await Promise.all([
    casePageApi.getCase(caseId),
    casePageApi.listSiteLogs(caseId),
    casePageApi.listCaseSchedule(caseId),
    api.clientTodos(caseId),
    casePageApi.listCaseAppointments(caseId),
    weeklyReportsApi.ofCase(caseId),
  ])
  return { caseData, logs, assignments, todos, appointments, progressToken, weekly }
}

export function weekFacts({ caseData, logs, assignments, todos, appointments, weekly: { from, to } }: WeekDesk): WeekFacts {
  return { caseData, logs, assignments, todos, appointments, from, to }
}

export function startingReport(desk: WeekDesk): WeeklyReport {
  const { draft, photos, from, to, weekNo } = desk.weekly
  return draft ? { ...draft, asks: withoutPassedDays(draft.asks, to), from, to, weekNo } : { id: 0, from, to, weekNo, ...weeklyDraft(weekFacts(desk)), photos: draftPhotosOf(photos, desk.logs, from, to) }
}

export function justSent({ draft, sent, to }: WeeklyReports): boolean {
  return !draft && sent.length > 0 && addDays(sent[0].to, justSentDays) >= to
}
