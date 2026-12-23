import type { Appointment, Case, CrewAssignment } from '../api/types.ts'
import { materialOrderCasePath } from './materialOrders.ts'
import { doneOnDay, scheduledCrewsOnDay, schedulePath } from './schedule.ts'

export type AgendaRow = {
  key: string
  when: string
  title: string
  detail: string
  to: string
  done?: boolean
  warning?: string
  phone?: { number: string; who: string }
  prepare?: { caseId: number; name: string }
}

const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('・')

function visitRow(visit: Appointment): AgendaRow {
  const when = visit.startsAt || '今天'
  if (visit.intakeId) {
    return { key: `intake-${visit.intakeId}`, when, title: visit.caseName || '未命名的新客', detail: joined('新客見面', visit.place), to: `/intakes?open=${visit.intakeId}` }
  }
  return {
    key: `visit-${visit.id}`,
    when,
    title: `${visit.caseName} 業主`,
    detail: joined(visit.title, visit.place),
    to: `/cases/${visit.caseId}?tab=schedule`,
    prepare: { caseId: visit.caseId, name: visit.caseName },
  }
}

function crewRow(crew: CrewAssignment, today: string): AgendaRow {
  return {
    key: `crew-${crew.id}`,
    when: crew.startsOn === today ? '進場' : '施工',
    title: joined(crew.trade, crew.crewName),
    detail: joined(crew.caseName, crew.confirmedAt && '師傅已確認'),
    to: schedulePath(crew.caseId, crew.id),
    done: doneOnDay(crew, today),
    warning: crew.reschedule ? '師傅要求改期，請到排程處理' : undefined,
    phone: crew.crewPhone ? { number: crew.crewPhone.replace(/[^\d+]/g, ''), who: crew.crewName || crew.trade } : undefined,
  }
}

function deliveryRows(cases: Case[]): AgendaRow[] {
  return cases.flatMap(({ id, name, summary }) =>
    (summary.deliveriesToday ?? []).map((delivery) => ({ key: `delivery-${delivery.id}`, when: '到貨', title: delivery.item, detail: joined(name, delivery.vendor), to: materialOrderCasePath(id) })),
  )
}

const byTime = (a: Appointment, b: Appointment) => (a.startsAt || '99').localeCompare(b.startsAt || '99')

export function agendaRows(visits: Appointment[], crews: CrewAssignment[], cases: Case[], today: string): AgendaRow[] {
  const entering = scheduledCrewsOnDay(crews, today).map((crew) => ({ crew, late: crew.startsOn === today ? 0 : 1 }))
  return [
    ...[...visits].sort(byTime).map(visitRow),
    ...entering.sort((a, b) => a.late - b.late).map(({ crew }) => crewRow(crew, today)),
    ...deliveryRows(cases),
  ]
}
