import { useCallback, useEffect, useRef, useState } from 'react'
import { seenSiteVisit, siteVisitApi } from '../api/siteVisit.ts'
import type { SiteVisit } from '../api/types.ts'
import { todayInTaipei } from './format.ts'
import { useOnline } from './network.ts'
import { useWhenRecorded } from './recorded.ts'
import { loadTicks, saveTicks, todoKey, type Ticks, withoutTick } from './siteVisitTicks.ts'
import { useLoaded } from './useLoaded.ts'
import { casePageApi } from '../api/casePage.ts'
import { isRetryableError } from '../api/request.ts'

function firstUnsent(visit: SiteVisit | null, ticks: Ticks) {
  return visit?.todos.find(({ id }) => ticks[todoKey(id)] !== undefined)
}

export function useSiteVisit(caseId: number) {
  const [today, setToday] = useState(todayInTaipei)
  const [ticks, setTicks] = useState(() => loadTicks(caseId, today))
  const [attempts, setAttempts] = useState(0)
  const online = useOnline()
  const sending = useRef(false)
  const loaded = useLoaded(`site-visit:${caseId}:${today}`, () => siteVisitApi.get(caseId))
  const { reload, set } = loaded
  const visit = loaded.value ?? seenSiteVisit(caseId, today)
  useWhenRecorded(caseId, reload)

  const change = useCallback(
    (next: (ticks: Ticks) => Ticks) => {
      setTicks((current) => {
        const changed = next(current)
        saveTicks(caseId, today, changed)
        return changed
      })
    },
    [caseId, today],
  )

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== 'visible') {
        return
      }
      const now = todayInTaipei()
      if (now !== today) {
        setToday(now)
        setTicks(loadTicks(caseId, now))
      } else {
        reload()
      }
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [caseId, today, reload])

  useEffect(() => {
    const todo = firstUnsent(visit, ticks)
    if (!visit || !todo || !online || sending.current) {
      return
    }
    const key = todoKey(todo.id)
    const wanted = ticks[key]
    const settle = (done: boolean) => {
      sending.current = false
      setAttempts((count) => count + 1)
      set({ ...visit, todos: visit.todos.map((other) => (other.id === todo.id ? { ...other, done } : other)) })
      change((current) => (current[key] === wanted ? withoutTick(current, key) : current))
    }
    sending.current = true
    casePageApi.setTodoDone(todo.id, wanted).then(
      () => settle(wanted),
      (failure: unknown) => {
        if (isRetryableError(failure)) {
          sending.current = false
          return
        }
        settle(todo.done)
        reload()
      },
    )
  }, [visit, ticks, online, attempts, change, reload, set])

  return { ...loaded, visit, ticks, tick: (key: string, done: boolean) => change((current) => ({ ...current, [key]: done })) }
}
