import { useState } from 'react'
import { api } from '../api/client.ts'
import { siteVisitApi } from '../api/siteVisit.ts'
import { ApiError } from '../api/request.ts'
import { visitsApi } from '../api/visits.ts'
import { wrapUpApi } from '../api/wrapUp.ts'
import { addDays } from './dateText.ts'
import { loadReminded } from './dayReminders.ts'
import { useWhenRecorded } from './recorded.ts'
import { casesTickedOn, loadTicks } from './siteVisitTicks.ts'
import { lastVisitDay } from './todayAgenda.ts'
import { useLoaded } from './useLoaded.ts'
import type { HalfDoneVisit } from './wrapUp.ts'

function noneWhenDeleted(failure: unknown): HalfDoneVisit[] {
  if (failure instanceof ApiError && failure.status === 404) {
    return []
  }
  throw failure
}

function visitsStartedOn(day: string): Promise<HalfDoneVisit[]> {
  return Promise.all(casesTickedOn(day).map((caseId) => siteVisitApi.get(caseId).then((visit) => [{ caseId, visit, ticks: loadTicks(caseId, day) }], noneWhenDeleted))).then((visits) => visits.flat())
}

export function useWrapUp(today: string) {
  const [reminded] = useState(() => loadReminded(today))
  const loaded = useLoaded(`wrap-up:${today}`, async () => {
    const tomorrow = addDays(today, 1)
    const [wrapUp, reminders, schedule, visits, ahead] = await Promise.all([
      wrapUpApi.get(),
      visitsApi.dayReminders(tomorrow),
      api.listSchedule(today, tomorrow),
      visitsStartedOn(today),
      api.listAppointments(today, lastVisitDay(today)),
    ])
    return { wrapUp, reminders, schedule, visits, ahead, reminded }
  })
  useWhenRecorded(null, loaded.reload)
  return loaded
}
