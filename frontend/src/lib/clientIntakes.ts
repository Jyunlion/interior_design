import type { CaseInput, ClientIntake, ClientIntakeAnswers, IntakeHouseType } from '../api/types.ts'
import { formatMoney } from './format.ts'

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

export function formatBudget(budget: number): string {
  if (budget <= 0) {
    return ''
  }
  const wan = budget / 10000
  return Number.isInteger(wan) ? `${formatMoney(budget)}（${wan} 萬）` : formatMoney(budget)
}

export function budgetFromWan(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') {
    return 0
  }
  const wan = Number(trimmed)
  if (!Number.isFinite(wan) || wan < 0 || wan > 100000) {
    return null
  }
  return Math.round(wan * 10000)
}

export function wanFromBudget(budget: number): string {
  return budget > 0 ? String(budget / 10000) : ''
}

export function intakeSummary(answers: ClientIntakeAnswers): string[] {
  return [
    answers.budget > 0 ? `預算：約 ${formatBudget(answers.budget)}` : '',
    answers.houseType ? `屋況：${houseTypeLabel(answers.houseType)}` : '',
    answers.areaPing > 0 ? `坪數：${answers.areaPing} 坪` : '',
    answers.finishBy ? `希望完工：${answers.finishBy.replace('-', ' 年 ')} 月` : '',
    answers.spaces ? `空間需求：${answers.spaces}` : '',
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
    notes: notes.length > 0 ? ['新客需求調查', ...notes].join('\n') : '',
  }
}

export function awaitingCase(intakes: ClientIntake[]): ClientIntake[] {
  return intakes.filter((intake) => intake.status === 'submitted')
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
  return intakes.filter((intake) => openedUnfilled(intake) && new Date(intake.lastOpenedAt ?? 0).getTime() >= since)
}
