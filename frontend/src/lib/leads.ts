import type { Appointment, Lead, LeadStep, LeadYear, StaleLead } from '../api/types.ts'
import { remindedOnText } from './clientReminders.ts'
import { formatDay, addDays } from './dateText.ts'
import { rangeText } from './estimateStatus.ts'

export const leadsPath = '/intakes'

export const leadStepLabels: Record<LeadStep, string> = {
  intake_waiting: '調查還沒填',
  intake_submitted: '換你約見面',
  case_created: '已建案',
  estimate_sent: '概算已傳',
  measured: '已丈量',
  agreement_sent: '設計委託單等簽',
  agreement_signed: '設計委託單已簽',
  proposal_sent: '提案等回覆',
  proposal_asked: '業主請你修改提案',
  proposal_chosen: '提案已選定',
  quote_sent: '報價等確認',
}

export function leadTitle(lead: Pick<StaleLead, 'name'>): string {
  return lead.name || '未命名的新客'
}

export function staleLeads(leads: Lead[]): StaleLead[] {
  return leads.filter(({ stale, step }) => stale && step !== 'intake_submitted')
}

export function answeredIntakeIds(leads: Lead[]): number[] {
  return leads.filter(({ step }) => step === 'intake_submitted').map(({ id }) => id)
}

function appointmentText({ startsOn, startsAt }: NonNullable<Lead['nextAppointment']>): string {
  return [formatDay(startsOn), startsAt].filter(Boolean).join(' ')
}

export function nextLeadMeeting(leads: Lead[], today: string, shown: Appointment | null = null): string {
  const day = (lead: Lead) => `${lead.nextAppointment?.startsOn} ${lead.nextAppointment?.startsAt}`
  const [next] = leads.filter(({ nextAppointment }) => nextAppointment && nextAppointment.startsOn > addDays(today, 1)).sort((a, b) => day(a).localeCompare(day(b)))
  const alreadyShown = next && shown?.startsOn === next.nextAppointment?.startsOn && (next.kind === 'intake' ? shown?.intakeId : shown?.caseId) === next.id
  return next?.nextAppointment && !alreadyShown ? `${appointmentText(next.nextAppointment)} ${leadTitle(next)}` : ''
}

export function leadIdleText(lead: Pick<Lead, 'idleDays'>): string {
  return lead.idleDays > 0 ? `${lead.idleDays} 天沒動` : '今天有動靜'
}

const expiredTexts: Partial<Record<LeadStep, string>> = {
  agreement_sent: '委託單已過期，業主不能簽',
  quote_sent: '報價已過期，業主不能簽',
}

export function leadDetails(lead: Lead): string[] {
  const { nextAppointment } = lead
  return [
    lead.expired ? (expiredTexts[lead.step] ?? '') : '',
    nextAppointment ? `${appointmentText(nextAppointment)} ${nextAppointment.title}`.trim() : '',
    lead.estimate ? `概算 ${rangeText(lead.estimate)}` : '',
    remindedOnText(lead.lastRemindedAt, lead.remindCount),
  ].filter(Boolean)
}

export function leadYearText(year: LeadYear): string {
  return year.came > 0 ? `近 12 個月來了 ${year.came} 位新客，其中 ${year.design} 位簽了設計委託單，${year.construction} 位簽了工程報價。` : ''
}
