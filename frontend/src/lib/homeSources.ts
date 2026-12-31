import { api } from '../api/client.ts'
import { crewWeekApi } from '../api/crewWeek.ts'
import { request } from '../api/request.ts'
import type { ArchivedReply, BorrowedDue, TaskSnooze } from '../api/types.ts'
import { comingMonday, needsSending, weekPlanTime } from './crewWeek.ts'
import { todayInTaipei } from './format.ts'
import { homeTasks, keepItems, type HomeSources, type HomeTask } from './homeTasks.ts'
import { splitSnoozed, type SnoozedEntry } from './taskSnooze.ts'

type Listed = Required<Omit<HomeSources, 'cases' | 'leads'>>

async function crewsToSend(): Promise<string[]> {
  const today = todayInTaipei()
  return weekPlanTime(today) ? (await crewWeekApi.week(comingMonday(today))).people.filter(needsSending).map(({ name }) => name) : []
}

const loads: { [Part in keyof Listed]: () => Promise<Listed[Part]> } = {
  payables: api.listDuePayables,
  notices: api.listStopNotices,
  overpayments: () => api.listOpenOverpayments().then((open) => open?.items ?? []),
  weekCrews: crewsToSend,
  todos: api.listDueTodos,
  samples: () => request<BorrowedDue[]>('GET', '/borrowed-samples/due'),
  archivedReplies: () => request<ArchivedReply[]>('GET', '/archived-replies'),
}

export function asList<T>(answer: T[]): T[] {
  return Array.isArray(answer) ? answer : []
}

export function loadHomeSources(): Promise<Partial<HomeSources>>[] {
  return Object.entries(loads).map(async ([part, load]) => ({ [part]: asList<unknown>(await load()) }))
}

export function shownTasks(sources: HomeSources, snoozes: TaskSnooze[], today: string): { visible: HomeTask[]; snoozed: SnoozedEntry[] } {
  const all = homeTasks(sources, today)
  const { hidden, snoozed } = splitSnoozed(all, snoozes, today)
  return { visible: keepItems(all, (_, item) => !hidden.has(item), sources, today), snoozed }
}
