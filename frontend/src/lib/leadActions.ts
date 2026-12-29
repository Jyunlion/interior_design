import type { Lead, LeadActionKind, LeadReplyAbout } from '../api/types.ts'
import { caseVisitsPath } from './agendaPath.ts'
import { itemSizesPath, listPath } from './casePlaces.ts'
import { firstMeetingMessage, intakeMessage } from './clientIntakes.ts'
import { listNames } from './clientListNames.ts'
import { intakeReminderMessage } from './clientReminders.ts'
import { todoReminderMessage } from './clientTodoReminders.ts'
import { designStepTarget, nextStepText } from './designStage.ts'
import { quotePath } from './quoteLinks.ts'
import { shareUrl } from './share.ts'

export type LeadActionView = { label: string; to: string } | { label: string; message: string; records: boolean }

const extendActionLabels: Partial<Record<LeadActionKind, string>> = { open_quote: '先延長報價期限', open_agreement: '先延長委託單期限' }

const actionLabels: Record<LeadActionKind, string> = {
  send_intake: '傳到 LINE',
  remind_intake: 'LINE 提醒填寫',
  create_case: '建立案件',
  design_step: '看案件',
  open_case: '看案件',
  open_agreement: '看設計委託單',
  open_proposal: '看設計提案',
  open_quote: '看報價單',
  remind_client: 'LINE 提醒業主',
  answer_client: '回覆業主提問',
}

function replyScreen(caseId: number, about?: LeadReplyAbout): { label: string; to: string } {
  switch (about) {
    case undefined:
      return { label: actionLabels.answer_client, to: `/cases/${caseId}?tab=changes` }
    case 'appointments':
      return { label: '回覆業主改時間', to: caseVisitsPath(caseId) }
    case 'item_sizes':
      return { label: '看業主改的尺寸', to: itemSizesPath(caseId) }
    case 'selections':
      return { label: '補新的選材', to: `/cases/${caseId}?tab=selections` }
    default:
      return { label: `看業主回覆的${listNames[about]}`, to: listPath(about, caseId) }
  }
}

function leadMessage(lead: Lead, portfolioLink: string): string {
  const link = shareUrl(lead.token ?? '')
  switch (lead.action.kind) {
    case 'send_intake':
      return intakeMessage(lead.clientName ?? '', link, portfolioLink)
    case 'remind_intake':
      return intakeReminderMessage(lead.clientName ?? '', link, portfolioLink)
    case 'remind_client':
      return lead.reminder ? todoReminderMessage({ name: lead.name, clientName: lead.clientName ?? '' }, lead.reminder) : ''
    default:
      return ''
  }
}

function designStepScreen({ id, nextStep }: Lead): string {
  if (!nextStep) {
    return `/cases/${id}`
  }
  const target = designStepTarget(id, nextStep)
  return 'to' in target ? target.to : `/cases/${id}?tab=${target.tab}`
}

function leadActionLabel({ action, nextStep, intakeAnswered, expired, waitingFor }: Lead): string {
  if (action.kind === 'design_step' && nextStep) {
    return nextStepText(nextStep, intakeAnswered)
  }
  if (action.kind === 'open_case' && waitingFor === 'designer') {
    return '看要處理的事'
  }
  return (expired ? extendActionLabels[action.kind] : undefined) ?? actionLabels[action.kind]
}

function leadScreen(lead: Lead): string {
  const targetId = lead.action.targetId ?? 0
  switch (lead.action.kind) {
    case 'design_step':
      return designStepScreen(lead)
    case 'open_agreement':
      return `/design-agreements/${targetId}`
    case 'open_proposal':
      return `/proposals/${targetId}`
    case 'open_quote':
      return quotePath(targetId, lead.id)
    default:
      return `/cases/${lead.id}`
  }
}

export const newCasePath = (intakeId: number, then: 'estimate' | 'first-meeting' | '' = '') => `/cases/new?intake=${intakeId}${then && `&then=${then}`}`

function answeredAction({ id, name, metOn, nextAppointment }: Lead): LeadActionView {
  if (nextAppointment) {
    return { label: '準備見面要問的', to: newCasePath(id, 'first-meeting') }
  }
  return metOn ? { label: '建立案件', to: newCasePath(id) } : { label: 'LINE 約見面', message: firstMeetingMessage({ label: name, contactName: '' }), records: false }
}

export function leadAction(lead: Lead, portfolioLink = ''): LeadActionView {
  if (lead.step === 'intake_submitted') {
    return answeredAction(lead)
  }
  if (lead.action.kind === 'answer_client') {
    return replyScreen(lead.id, lead.action.about)
  }
  const label = leadActionLabel(lead)
  const message = leadMessage(lead, portfolioLink)
  return message ? { label, message, records: lead.action.kind !== 'send_intake' } : { label, to: leadScreen(lead) }
}

export function leadNextText(lead: Lead): string {
  const { label } = leadAction(lead)
  return lead.step === 'intake_submitted' ? label.replace('LINE ', '') : label
}
