import type { CaseInput, ClientIntake, ClientIntakeAnswers, IntakeHouseType } from '../api/types.ts'
import { daysWaitingSince } from './clientReminders.ts'
import { formatShortDateTime } from './format.ts'
import { intakeBudgetText, normalizedNumberText } from './intakeBudget.ts'
import { lifestyleSummary } from './intakeLifestyle.ts'
import { formatDay } from './schedule.ts'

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

export function intakeMessage(label: string, link: string): string {
  const greeting = label ? `${label}您好` : '您好'
  return [
    `${greeting}，謝謝您找我們討論裝修！見面前想先了解您的需求，麻煩花 3 分鐘填一下預算、坪數、屋況、空間需求和希望完工時間，方便的話附幾張現況照片：`,
    link,
    '填完之後還可以再改，見面時我們就能直接討論細節，謝謝！',
  ].join('\n')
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

export function intakeSummary(answers: ClientIntakeAnswers): string[] {
  return [
    intakeBudgetText(answers),
    answers.houseType ? `屋況：${houseTypeLabel(answers.houseType)}` : '',
    answers.areaPing > 0 ? `坪數：${answers.areaPing} 坪` : '',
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

export function intakeTime(intake: ClientIntake): string {
  if (intake.updatedAt) {
    return `${formatShortDateTime(intake.updatedAt)} 填寫`
  }
  if (intake.lastOpenedAt) {
    return `${formatShortDateTime(intake.lastOpenedAt)} 看過，對方還沒填`
  }
  return `${formatShortDateTime(intake.createdAt)} 產生，對方還沒填`
}

export function awaitingCase(intakes: ClientIntake[]): ClientIntake[] {
  return intakes.filter((intake) => intake.status === 'submitted' && !intake.pausedAt)
}

export function daysAwaitingDesigner(intake: Pick<ClientIntake, 'submittedAt'>, today: string): number {
  return intake.submittedAt ? Math.max(0, daysWaitingSince(intake.submittedAt, today)) : 0
}

export function longestWaiting(intakes: ClientIntake[], today: string): number {
  return Math.max(0, ...intakes.map((intake) => daysAwaitingDesigner(intake, today)))
}

export type MeetingStage = 'none' | 'ahead' | 'passed'

export function meetingStage(intake: Pick<ClientIntake, 'meetingOn'>, today: string): MeetingStage {
  if (!intake.meetingOn) {
    return 'none'
  }
  return intake.meetingOn >= today ? 'ahead' : 'passed'
}

export function meetingText(intake: Pick<ClientIntake, 'meetingOn' | 'meetingAt'>): string {
  return `${formatDay(intake.meetingOn ?? '')}${intake.meetingAt ? ` ${intake.meetingAt} ` : ''}見面`
}

export function firstMeetingMessage(intake: Pick<ClientIntake, 'label' | 'contactName'>): string {
  const name = intake.contactName || intake.label
  return `${name ? `${name}您好` : '您好'}，謝謝您填了需求調查，內容我都看過了！想跟您約時間見面，聊聊您的想法，也看看房子的現況。請問最近哪幾天、什麼時段您比較方便呢？`
}

export const openedNoticeDays = 7

export function openedUnfilled(intake: ClientIntake): boolean {
  return intake.status === 'waiting' && intake.lastOpenedAt !== null
}

export function intakeStatus(intake: ClientIntake): { text: string; badge: string } {
  return openedUnfilled(intake) ? { text: '已看過、未填', badge: 'requested' } : statusLabels[intake.status]
}

export function recentlyOpenedUnfilled(intakes: ClientIntake[], now: Date): ClientIntake[] {
  const since = now.getTime() - openedNoticeDays * 24 * 60 * 60 * 1000
  return intakes.filter((intake) => openedUnfilled(intake) && !intake.pausedAt && new Date(intake.lastOpenedAt ?? 0).getTime() >= since)
}
