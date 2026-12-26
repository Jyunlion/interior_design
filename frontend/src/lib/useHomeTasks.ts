import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.ts'
import { crewWeekApi } from '../api/crewWeek.ts'
import type { BorrowedDue, Case, Lead, TaskSnooze } from '../api/types.ts'
import { comingMonday, needsSending, weekPlanTime } from './crewWeek.ts'
import { todayInTaipei } from './format.ts'
import { homeTasks, keepItems, type HomeItem, type HomeSources, type HomeTask } from './homeTasks.ts'
import { staleLeads } from './leads.ts'
import { itemTarget, splitSnoozed, type SnoozedEntry, type SnoozeTarget } from './taskSnooze.ts'
import { request } from '../api/request.ts'

export type HomeTaskList = {
  visible: HomeTask[]
  snoozed: SnoozedEntry[]
  failed: boolean
  leads: Lead[] | null
  leadsFailed: boolean
  snooze: (home: HomeTask, items: HomeItem[], until: string) => Promise<boolean>
  unsnooze: (target: SnoozeTarget) => Promise<boolean>
}

function listed<T>(loading: Promise<T[]>): Promise<T[]> {
  return loading.then((list) => (Array.isArray(list) ? list : [])).catch(() => [])
}

function sameTarget(a: SnoozeTarget, b: SnoozeTarget): boolean {
  return a.taskKey === b.taskKey && a.fingerprint === b.fingerprint
}

export function useHomeTasks(cases: Case[], enabled = true): HomeTaskList {
  const [sources, setSources] = useState<Omit<HomeSources, 'cases'>>({})
  const [snoozes, setSnoozes] = useState<TaskSnooze[]>([])
  const [failed, setFailed] = useState(false)
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [leadsFailed, setLeadsFailed] = useState(false)
  const today = todayInTaipei()

  useEffect(() => {
    if (!enabled) {
      return
    }
    const keep = (part: Partial<HomeSources>) => setSources((current) => ({ ...current, ...part }))
    void listed(api.listDuePayables()).then((payables) => keep({ payables }))
    void listed(api.listStopNotices()).then((notices) => keep({ notices }))
    void listed(api.listOpenOverpayments().then((open) => open?.items ?? [])).then((overpayments) => keep({ overpayments }))
    api
      .leadBoard()
      .then((board) => {
        const open = board.leads ?? []
        setLeads(open)
        keep({ leads: staleLeads(open) })
      })
      .catch(() => setLeadsFailed(true))
    if (weekPlanTime(todayInTaipei())) {
      void listed(crewWeekApi.week(comingMonday(todayInTaipei())).then(({ people }) => people.filter(needsSending).map(({ name }) => name))).then((weekCrews) => keep({ weekCrews }))
    }
    void listed(api.listDueTodos()).then((todos) => keep({ todos }))
    void listed(request<BorrowedDue[]>('GET', '/borrowed-samples/due')).then((samples) => keep({ samples }))
    void listed(api.listTaskSnoozes()).then((earlier) => setSnoozes((current) => [...earlier.filter((entry) => !current.some((own) => sameTarget(own, entry))), ...current]))
  }, [enabled])

  const { visible, snoozed } = useMemo(() => {
    const everything = { ...sources, cases }
    const all = enabled ? homeTasks(everything, today) : []
    const split = splitSnoozed(all, snoozes, today)
    return { visible: keepItems(all, (_, item) => !split.hidden.has(item), everything, today), snoozed: split.snoozed }
  }, [cases, enabled, sources, snoozes, today])

  async function save(target: SnoozeTarget, until: string): Promise<boolean> {
    const next = { ...target, until }
    try {
      await api.snoozeTask(next)
      setSnoozes((current) => [...current.filter((entry) => !sameTarget(entry, target)), next])
      return true
    } catch {
      return false
    }
  }

  async function snooze({ task }: HomeTask, items: HomeItem[], until: string): Promise<boolean> {
    const saved = await Promise.all(items.map((item) => save(itemTarget(task, item), until)))
    const complete = saved.every(Boolean)
    setFailed(!complete)
    return complete
  }

  async function unsnooze({ taskKey, fingerprint }: SnoozeTarget): Promise<boolean> {
    const target = { taskKey, fingerprint }
    try {
      await api.clearTaskSnooze(target)
      setFailed(false)
      setSnoozes((current) => current.filter((entry) => !sameTarget(entry, target)))
      return true
    } catch {
      setFailed(true)
      return false
    }
  }

  return { visible, snoozed, failed, leads, leadsFailed, snooze, unsnooze }
}
