import { useEffect, useMemo, useState } from 'react'
import { api, leadApi } from '../api/client.ts'
import type { Case, TaskSnooze } from '../api/types.ts'
import { todayInTaipei } from './format.ts'
import { homeTasks, type HomeSources, type HomeTask } from './homeTasks.ts'
import { snoozeFingerprint, splitSnoozed } from './taskSnooze.ts'
import type { TodayTask } from './todayTasks.ts'

export type SnoozedHomeTask = { task: TodayTask; until: string }

export type HomeTaskList = {
  visible: HomeTask[]
  snoozed: SnoozedHomeTask[]
  failed: boolean
  snooze: (task: TodayTask, until: string) => Promise<void>
  unsnooze: (task: TodayTask) => Promise<void>
}

function listed<T>(loading: Promise<T[]>): Promise<T[]> {
  return loading.then((list) => (Array.isArray(list) ? list : [])).catch(() => [])
}

function sameSnooze(snooze: TaskSnooze, taskKey: string, fingerprint: string): boolean {
  return snooze.taskKey === taskKey && snooze.fingerprint === fingerprint
}

export function useHomeTasks(cases: Case[], enabled = true): HomeTaskList {
  const [sources, setSources] = useState<Omit<HomeSources, 'cases'>>({})
  const [snoozes, setSnoozes] = useState<TaskSnooze[]>([])
  const [failed, setFailed] = useState(false)
  const today = todayInTaipei()

  useEffect(() => {
    if (!enabled) {
      return
    }
    const keep = (part: Partial<HomeSources>) => setSources((current) => ({ ...current, ...part }))
    void listed(api.listDuePayables()).then((payables) => keep({ payables }))
    void listed(api.listStopNotices()).then((notices) => keep({ notices }))
    void listed(api.listOpenOverpayments().then((open) => open?.items ?? [])).then((overpayments) => keep({ overpayments }))
    void listed(leadApi.stale()).then((leads) => keep({ leads }))
    void listed(api.listDueTodos()).then((todos) => keep({ todos }))
    void listed(api.listTaskSnoozes()).then(setSnoozes)
  }, [enabled])

  const { visible, snoozed } = useMemo(() => {
    const all = enabled ? homeTasks({ ...sources, cases }, today) : []
    const split = splitSnoozed(all.map(({ task }) => task), snoozes, today)
    return { visible: all.filter(({ task }) => split.visible.includes(task)), snoozed: split.snoozed }
  }, [cases, enabled, sources, snoozes, today])

  async function snooze(task: TodayTask, until: string) {
    const next = { taskKey: task.key, fingerprint: snoozeFingerprint(task), until }
    try {
      await api.snoozeTask(next)
      setFailed(false)
      setSnoozes((current) => [...current.filter((entry) => !sameSnooze(entry, next.taskKey, next.fingerprint)), next])
    } catch {
      setFailed(true)
    }
  }

  async function unsnooze(task: TodayTask) {
    const target = { taskKey: task.key, fingerprint: snoozeFingerprint(task) }
    try {
      await api.clearTaskSnooze(target)
      setFailed(false)
      setSnoozes((current) => current.filter((entry) => !sameSnooze(entry, target.taskKey, target.fingerprint)))
    } catch {
      setFailed(true)
    }
  }

  return { visible, snoozed, failed, snooze, unsnooze }
}
