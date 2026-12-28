import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.ts'
import type { Case, Lead, TaskSnooze } from '../api/types.ts'
import { todayInTaipei } from './format.ts'
import { asList, loadHomeSources, shownTasks } from './homeSources.ts'
import type { HomeItem, HomeSources, HomeTask } from './homeTasks.ts'
import { staleLeads } from './leads.ts'
import { itemTarget, type SnoozedEntry, type SnoozeTarget } from './taskSnooze.ts'

export type HomeTaskList = {
  visible: HomeTask[]
  snoozed: SnoozedEntry[]
  failed: boolean
  leads: Lead[] | null
  leadsFailed: boolean
  snooze: (home: HomeTask, items: HomeItem[], until: string) => Promise<boolean>
  unsnooze: (target: SnoozeTarget) => Promise<boolean>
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
    loadHomeSources().forEach((load) => void load.then(keep, () => undefined))
    api
      .leadBoard()
      .then((board) => {
        const open = board.leads ?? []
        setLeads(open)
        keep({ leads: staleLeads(open) })
      })
      .catch(() => setLeadsFailed(true))
    void api.listTaskSnoozes().then(
      (earlier) => setSnoozes((current) => [...asList(earlier).filter((entry) => !current.some((own) => sameTarget(own, entry))), ...current]),
      () => undefined,
    )
  }, [enabled])

  const { visible, snoozed } = useMemo(
    () => (enabled ? shownTasks({ ...sources, cases }, snoozes, today) : { visible: [], snoozed: [] }),
    [cases, enabled, sources, snoozes, today],
  )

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
