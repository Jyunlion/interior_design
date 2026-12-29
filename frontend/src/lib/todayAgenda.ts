import type { Appointment, Case, CrewAssignment } from '../api/types.ts'
import { caseVisitsPath } from './agendaPath.ts'
import { siteVisitPath } from './siteVisitPath.ts'
import { addDays, formatDay, taipeiDay } from './dateText.ts'
import { timeInTaipei } from './format.ts'
import { doneOnDay, scheduledCrewsOnDay } from './crewsOnDay.ts'
import { schedulePath, materialOrderCasePath } from './casePlaces.ts'
import { appointmentDayLabel, stillOn } from './appointmentDays.ts'

export type AgendaRow = {
  key: string
  when: string
  title: string
  detail: string
  to: string
  visit?: boolean
  done?: boolean
  warning?: string
  phone?: { number: string; who: string; visitId: number }
  prepare?: { caseId: number; name: string }
}

const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('・')

export function visitPath({ id, caseId, intakeId, moving }: Pick<Appointment, 'id' | 'caseId' | 'intakeId' | 'moving'>): string {
  return intakeId ? `/intakes?open=${intakeId}` : `${caseVisitsPath(caseId)}${moving ? `&visit=${id}` : ''}`
}

export function newTimeText({ startsOn, intakeId, caseName }: Appointment): string {
  return `和${intakeId ? caseName || '新客' : `${caseName} 業主`}約新時間（原本 ${formatDay(startsOn)}）`
}

function visitRow(visit: Appointment): AgendaRow {
  const when = visit.startsAt || '今天'
  if (visit.intakeId) {
    return { key: `intake-${visit.intakeId}`, visit: true, when, title: visit.caseName || '未命名的新客', detail: joined('新客見面', visit.place), to: visitPath(visit) }
  }
  return {
    key: `visit-${visit.id}`,
    visit: true,
    when,
    title: `${visit.caseName} 業主`,
    detail: joined(visit.title, visit.place),
    to: visitPath(visit),
    prepare: { caseId: visit.caseId, name: visit.caseName },
  }
}

function crewNow({ arrivedAt, takeOver, startsOn, confirmedAt, confirmedByPhone }: CrewAssignment, today: string): string {
  const cameAt = arrivedAt ?? takeOver?.at
  if (cameAt && startsOn === today && taipeiDay(cameAt) === today) {
    return `${timeInTaipei(cameAt)} 到工地`
  }
  return confirmedAt === null ? '' : confirmedByPhone ? '電話確認' : '師傅已確認'
}

function crewRow(crew: CrewAssignment, today: string): AgendaRow {
  return {
    key: `crew-${crew.id}`,
    when: crew.startsOn === today ? '進場' : '施工',
    title: joined(crew.trade, crew.crewName),
    detail: joined(crew.caseName, crewNow(crew, today)),
    to: schedulePath(crew.caseId, crew.id),
    done: doneOnDay(crew, today),
    warning: crew.reschedule ? '師傅要求改期，請到排程處理' : undefined,
    phone: crew.crewPhone ? { number: crew.crewPhone.replace(/[^\d+]/g, ''), who: crew.crewName || crew.trade, visitId: crew.id } : undefined,
  }
}

function deliveryRows(cases: Case[]): AgendaRow[] {
  return cases.flatMap(({ id, name, summary }) =>
    (summary.deliveriesToday ?? []).map((delivery) => ({ key: `delivery-${delivery.id}`, when: '到貨', title: delivery.item, detail: joined(name, delivery.vendor), to: materialOrderCasePath(id) })),
  )
}

const byTime = (a: Appointment, b: Appointment) => (a.startsAt || '99').localeCompare(b.startsAt || '99')

const daysAhead = 13

export function lastVisitDay(today: string): string {
  return addDays(today, daysAhead)
}

export function nextVisit(visits: Appointment[], today: string): Appointment | null {
  const going = stillOn(visits)
  if (going.some(({ startsOn }) => startsOn === today)) {
    return null
  }
  return going.filter(({ startsOn }) => startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn) || byTime(a, b))[0] ?? null
}

export function nextVisitText({ startsOn, startsAt, intakeId, caseName, title }: Appointment, today: string): string {
  const who = intakeId ? `見${caseName || '新客'}` : `${caseName} 業主${title}`
  return [appointmentDayLabel(startsOn, today) || formatDay(startsOn), startsAt, who].filter(Boolean).join(' ')
}

export function siteListPath(visits: Appointment[], crews: CrewAssignment[], today: string): string | null {
  const sites = [...stillOn(visits).filter(({ startsOn }) => startsOn === today), ...scheduledCrewsOnDay(crews, today)].map(({ caseId }) => caseId).filter(Boolean)
  return sites.length === 0 ? null : siteVisitPath(sites.every((id) => id === sites[0]) ? sites[0] : undefined)
}

export function agendaRows(visits: Appointment[], crews: CrewAssignment[], cases: Case[], today: string): AgendaRow[] {
  const todays = stillOn(visits).filter(({ startsOn }) => startsOn === today)
  const entering = scheduledCrewsOnDay(crews, today).map((crew) => ({ crew, late: crew.startsOn === today ? 0 : 1 }))
  return [
    ...todays.sort(byTime).map(visitRow),
    ...entering.sort((a, b) => a.late - b.late).map(({ crew }) => crewRow(crew, today)),
    ...deliveryRows(cases),
  ]
}
