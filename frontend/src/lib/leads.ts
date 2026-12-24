import type { Lead, LeadActionKind, LeadStep, LeadYear, StaleLead } from '../api/types.ts'
import { intakeMessage } from './clientIntakes.ts'
import { intakeReminderMessage, remindedOnText } from './clientReminders.ts'
import { todoReminderMessage } from './clientTodoReminders.ts'
import { estimatePath, rangeText } from './estimates.ts'
import { intakeBudgetText } from './intakeBudget.ts'
import { quotePath } from './quoteLinks.ts'
import { formatDay } from './schedule.ts'
import { shareUrl } from './share.ts'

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

export type LeadActionView = { label: string; to: string } | { label: string; message: string; records: boolean }

const extendActionLabels: Partial<Record<LeadActionKind, string>> = { open_quote: '先延長報價期限', open_agreement: '先延長委託單期限' }

const actionLabels: Record<LeadActionKind, string> = {
  send_intake: '傳到 LINE',
  remind_intake: 'LINE 提醒填寫',
  create_case: '建立案件',
  measure: '去丈量',
  edit_estimate: '完成概算',
  open_estimate: '看概算',
  start_agreement: '開設計委託單',
  edit_agreement: '完成設計委託單',
  open_agreement: '看設計委託單',
  start_proposal: '做設計提案',
  edit_proposal: '完成設計提案',
  open_proposal: '看設計提案',
  revise_proposal: '改設計提案',
  start_quote: '開始報價',
  edit_quote: '完成報價單',
  open_quote: '看報價單',
  remind_client: 'LINE 提醒業主',
  answer_client: '回覆業主提問',
}

function leadMessage(lead: Lead): string {
  const link = shareUrl(lead.token ?? '')
  switch (lead.action.kind) {
    case 'send_intake':
      return intakeMessage(lead.clientName ?? '', link)
    case 'remind_intake':
      return intakeReminderMessage(lead.clientName ?? '', link)
    case 'remind_client':
      return lead.reminder ? todoReminderMessage({ name: lead.name, clientName: lead.clientName ?? '' }, lead.reminder) : ''
    default:
      return ''
  }
}

function leadScreen(lead: Lead): string {
  const targetId = lead.action.targetId ?? 0
  switch (lead.action.kind) {
    case 'create_case':
      return `/cases/new?intake=${lead.id}`
    case 'measure':
      return `/cases/${lead.id}/measurements`
    case 'edit_estimate':
    case 'open_estimate':
      return estimatePath(lead.id)
    case 'start_agreement':
      return `/cases/${lead.id}?tab=design-agreement`
    case 'edit_agreement':
    case 'open_agreement':
      return `/design-agreements/${targetId}`
    case 'start_proposal':
      return `/cases/${lead.id}?tab=proposals`
    case 'edit_proposal':
    case 'open_proposal':
    case 'revise_proposal':
      return `/proposals/${targetId}`
    case 'edit_quote':
    case 'open_quote':
      return quotePath(targetId, lead.id)
    case 'answer_client':
      return `/cases/${lead.id}?tab=changes`
    default:
      return `/cases/${lead.id}?tab=quotes`
  }
}

export function leadAction(lead: Lead): LeadActionView {
  const label = (lead.expired ? extendActionLabels[lead.action.kind] : undefined) ?? actionLabels[lead.action.kind]
  const message = leadMessage(lead)
  return message ? { label, message, records: lead.action.kind !== 'send_intake' } : { label, to: leadScreen(lead) }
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
