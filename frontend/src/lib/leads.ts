import type { Lead, LeadStep, LeadYear, StaleLead } from '../api/types.ts'
import { remindedOnText } from './clientReminders.ts'
import { rangeText } from './estimates.ts'
import { intakeBudgetText } from './intakeBudget.ts'
import { formatDay } from './schedule.ts'

export const leadsPath = '/intakes'

export const leadStepLabels: Record<LeadStep, string> = {
  intake_waiting: '問卷未填',
  intake_submitted: '問卷已填',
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
    nextAppointment ? [formatDay(nextAppointment.startsOn), nextAppointment.startsAt, nextAppointment.title].filter(Boolean).join(' ') : '',
    intakeBudgetText({ budget: lead.budget ?? 0, budgetText: lead.budgetText }),
    lead.estimate ? `概算 ${rangeText(lead.estimate)}` : '',
    remindedOnText(lead.lastRemindedAt, lead.remindCount),
  ].filter(Boolean)
}

export function leadYearText(year: LeadYear): string {
  return year.came > 0 ? `近 12 個月來了 ${year.came} 位新客，其中 ${year.design} 位簽了設計委託單，${year.construction} 位簽了工程報價。` : ''
}
