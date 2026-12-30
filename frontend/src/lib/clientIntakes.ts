import type { CaseInput, ClientIntake, ClientIntakeAnswers, IntakeHouseType } from '../api/types.ts'
import { daysWaitingSince, portfolioReminder } from './clientReminders.ts'
import { intakeBudgetText, normalizedNumberText } from './intakeBudget.ts'
import { lifestyleSummary } from './intakeLifestyle.ts'
import { toClient } from './myWords.ts'
import { formatDay } from './dateText.ts'

export const houseTypes: { key: Exclude<IntakeHouseType, ''>; label: string }[] = [
  { key: 'new', label: '新成屋' },
  { key: 'resale', label: '中古屋' },
  { key: 'old', label: '老屋翻新' },
]

export function houseTypeLabel(type: IntakeHouseType): string {
  return houseTypes.find((option) => option.key === type)?.label ?? ''
}

export const statusLabels: Record<ClientIntake['status'], { text: string; badge: string }> = {
  waiting: { text: '未填', badge: 'warning' },
  submitted: { text: '已填', badge: 'confirmed' },
  converted: { text: '已建案', badge: 'sent' },
  disabled: { text: '已停用', badge: 'overdue' },
}

export function intakeTitle(intake: Pick<ClientIntake, 'label' | 'contactName'>): string {
  return intake.contactName || intake.label || '未命名的新客'
}

export function intakeMessage(label: string, link: string, portfolioLink = ''): string {
  const lines = [
    '謝謝您找我們討論裝修！見面前想先了解您的需求，麻煩花 3 分鐘填一下預算、坪數、屋況、空間需求和希望完工時間，方便的話附幾張現況照片：',
    link,
    '填完之後還可以再改，見面時我們就能直接討論細節，謝謝！',
  ]
  return toClient(label, lines.join('\n') + portfolioReminder(portfolioLink))
}

const maxAreaPing = 10000

export function parseAreaPing(text: string): number | null {
  const normalized = normalizedNumberText(text)
  if (normalized === '') {
    return 0
  }
  const match = /^(\d+(?:\.\d+)?)坪?$/.exec(normalized)
  if (!match) {
    return null
  }
  const area = Number(match[1])
  return area <= maxAreaPing ? area : null
}

const areaRange = /^(\d+(?:\.\d+)?)坪?[-~～–—至到](\d+(?:\.\d+)?)坪?$/
const openArea = /^\d+(?:\.\d+)?坪?(?:以上|以下|以內|左右|上下|多)坪?$/

export const maxAreaTextLength = 40

export const areaChoices = ['20 坪以下', '20-30 坪', '30-40 坪', '40-50 坪', '50 坪以上']

export type IntakeArea = { areaPing: number; areaText: string }

export function readIntakeArea(text: string): IntakeArea | null {
  const areaPing = parseAreaPing(text)
  if (areaPing !== null) {
    return { areaPing, areaText: '' }
  }
  const normalized = normalizedNumberText(text)
  const range = areaRange.exec(normalized)
  const readable = range ? Number(range[1]) < Number(range[2]) : openArea.test(normalized)
  return readable ? { areaPing: 0, areaText: text.trim() } : null
}

export function intakeAreaText({ areaPing, areaText = '' }: Pick<ClientIntakeAnswers, 'areaPing' | 'areaText'>): string {
  return areaPing > 0 ? `${areaPing} 坪` : areaText && !areaText.includes('坪') ? `${areaText} 坪` : areaText
}

export function monthWithin(today: string, months: number): string {
  const [year, month] = today.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 7)
}

export function intakeSummary(answers: ClientIntakeAnswers): string[] {
  return [
    intakeBudgetText(answers),
    answers.houseType ? `屋況：${houseTypeLabel(answers.houseType)}` : '',
    intakeAreaText(answers) && `坪數：${intakeAreaText(answers)}`,
    answers.finishBy ? `希望完工：${answers.finishBy.replace('-', ' 年 ')} 月` : '',
    answers.spaces ? `空間需求：${answers.spaces}` : '',
    ...lifestyleSummary(answers.lifestyle),
  ].filter(Boolean)
}

export function caseDraftFromIntake(intake: ClientIntake): Partial<CaseInput> {
  const clientName = intake.contactName || intake.label
  const notes = intakeSummary(intake)
  return {
    name: [clientName, intake.address].filter(Boolean).join(' '),
    clientName,
    clientPhone: intake.phone,
    address: intake.address,
    areaPing: intake.areaPing,
    budget: intake.budget,
    notes: notes.length > 0 ? ['新客需求調查', ...notes].join('\n') : '',
  }
}

export function daysAwaitingDesigner(intake: Pick<ClientIntake, 'submittedAt'>, today: string): number {
  return intake.submittedAt ? Math.max(0, daysWaitingSince(intake.submittedAt, today)) : 0
}

export function meetingText(intake: Pick<ClientIntake, 'meetingOn' | 'meetingAt' | 'meetingMoving'>): string {
  return `${formatDay(intake.meetingOn ?? '')}${intake.meetingAt ? ` ${intake.meetingAt} ` : ''}見面${intake.meetingMoving ? '（已告訴對方要改時間）' : ''}`
}

export function firstMeetingMessage(intake: Pick<ClientIntake, 'label' | 'contactName'>): string {
  const name = intake.contactName || intake.label
  return toClient(name, '謝謝您填了需求調查，內容我都看過了！想跟您約時間見面，聊聊您的想法，也看看房子的現況。請問最近哪幾天、什麼時段您比較方便呢？')
}

export function openedUnfilled(intake: ClientIntake): boolean {
  return intake.status === 'waiting' && intake.lastOpenedAt !== null
}

export function intakeStatus(intake: ClientIntake): { text: string; badge: string } {
  return openedUnfilled(intake) ? { text: '已看過、未填', badge: 'requested' } : statusLabels[intake.status]
}
