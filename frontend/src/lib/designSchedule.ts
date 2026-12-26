import type { AgreedDesignEnd, DesignDateChange, DesignSchedule, DesignStep, DesignStepProof, ShareDesignStep, WorkCalendar } from '../api/types.ts'
import { formatShortDate } from './format.ts'
import { shareUrlAt } from './share.ts'
import { daysBetween } from './todos.ts'
import { shiftLater } from './workCalendar.ts'
import { formatDay } from './dateText.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

export const designStepNameLimit = 30

export const designStepProofLabels: Record<DesignStepProof, string> = {
  measured: '已有丈量尺寸',
  proposal_sent: '提案已傳給業主',
  revision_chosen: '業主已選定修改後的提案',
  quote_confirmed: '報價已確認',
}

type ClientSchedule = Pick<DesignSchedule, 'steps' | 'started' | 'signed'>

function isFinished(step: DesignStep): boolean {
  return step.finished ?? step.doneAt !== null
}

function showsOpenOnly({ started, signed }: ClientSchedule): boolean {
  return started || Boolean(signed)
}

export function toClientStep(step: DesignStep): ShareDesignStep {
  return { name: step.name, dueOn: step.dueOn, changedFrom: step.changedFrom, done: isFinished(step) }
}

export function isOpenStep(step: DesignStep): boolean {
  return !step.doneAt && !step.skippedAt
}

export function clientVisibleSteps(schedule: ClientSchedule): DesignStep[] {
  const openOnly = showsOpenOnly(schedule)
  return schedule.steps.filter((step) => !step.skippedAt && !(openOnly && isFinished(step)))
}

export function designDateChangeText({ name, from, dueOn }: Omit<DesignDateChange, 'stepId'>, today: string): string {
  return dueOn < today ? `${name}：日期有調整，新日期待設計師更新` : `${name}：${formatDay(from)}改到 ${formatDay(dueOn)}`
}

export function changeSeenText(step: DesignStep): string {
  if (step.unseenChangeFrom) {
    return '業主還沒按「知道了」'
  }
  return step.changeSeenAt ? `業主知道了 ${formatShortDate(step.changeSeenAt)}` : ''
}

export function currentStepIndex(steps: ShareDesignStep[]): number {
  return steps.findIndex((step) => !step.done)
}

export function clientStepDate(step: ShareDesignStep, today: string): string {
  if (step.done) {
    return '已完成'
  }
  if (step.dueOn < today) {
    return `原訂 ${formatDay(step.dueOn)}，新日期待設計師更新`
  }
  const changed = step.changedFrom ? `，原訂 ${formatDay(step.changedFrom)}` : ''
  return `預計 ${formatDay(step.dueOn)}${changed}`
}

export function overdueSteps(steps: DesignStep[], today: string): DesignStep[] {
  return steps.filter((step) => isOpenStep(step) && step.dueOn < today)
}

export function suggestedSteps(steps: DesignStep[]): DesignStep[] {
  return steps.filter((step) => isOpenStep(step) && step.proof)
}

export function laterOpenSteps(steps: DesignStep[], id: number): DesignStep[] {
  return steps.slice(steps.findIndex((step) => step.id === id) + 1).filter(isOpenStep)
}

export function pastAgreedEnd(steps: DesignStep[], agreed: AgreedDesignEnd | undefined): DesignStep | undefined {
  const last = steps.filter((step) => isOpenStep(step) && step.kind !== 'quote').at(-1)
  return agreed && last && last.dueOn > agreed.endOn ? last : undefined
}

export function plannedAfterMove(steps: DesignStep[], calendar: WorkCalendar | undefined, id: number, dueOn: string, withLater: boolean): DesignStep[] {
  const moved = steps.find((step) => step.id === id)
  if (!moved) {
    return steps
  }
  const later = new Set(withLater ? laterOpenSteps(steps, id).map((step) => step.id) : [])
  return steps
    .map((step) => (step.id === id ? { ...step, dueOn } : later.has(step.id) ? { ...step, dueOn: shiftLater(calendar, step.dueOn, moved.dueOn, dueOn) } : step))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
}

export function agreedEndText(last: DesignStep, agreed: AgreedDesignEnd): string {
  return `最後一步設計「${last.name}」排到 ${formatDay(last.dueOn)}，比設計委託單的預計完成日 ${formatDay(agreed.endOn)}晚。`
}

export function agreedBasisText({ days, startOn, basis, waitingExcluded }: AgreedDesignEnd): string {
  const start = formatDay(startOn)
  const counted = {
    signed: `從業主簽名日 ${start}起算`,
    awaiting_first_fee: `收到第一期設計費後才起算；現在還沒收到，先從業主簽名日 ${start}算`,
    first_fee: `從收到第一期設計費的 ${start}起算`,
  }[basis]
  return `委託單寫預計 ${days} 天，${counted}。${waitingExcluded ? '等業主確認的時間不算在內。' : ''}`
}

export function designerStepDate(step: DesignStep, today: string): string {
  const day = formatDay(step.dueOn)
  if (step.doneAt) {
    return `${day}・已完成`
  }
  if (step.skippedAt) {
    return '不需要'
  }
  const late = daysBetween(step.dueOn, today)
  const state = late > 0 ? `・已過 ${late} 天` : late === 0 ? '・今天' : ''
  const changed = step.changedFrom ? `・原訂 ${formatDay(step.changedFrom)}` : ''
  return `${day}${state}${changed}`
}

export const designProgressAnchor = 'design-progress-title'

export const openDesignAnchor = 'design-open-title'

export function designScheduleMessage(caseData: MessageCase, schedule: ClientSchedule, today: string, progressToken: string): string {
  const visible = clientVisibleSteps(schedule)
  const openOnly = showsOpenOnly(schedule)
  const shared = visible.map(toClientStep)
  const current = currentStepIndex(shared)
  const lines = shared.map((step, index) => {
    const mark = step.done ? '✓ ' : index === current && !openOnly ? '▶ ' : '・'
    return `${mark}${step.name}：${clientStepDate(step, today)}`
  })
  const subject = `「${caseData.name}」的`
  const title = openOnly ? '還在進行的設計' : '設計時程'
  const changes = visible.flatMap((step) => (step.unseenChangeFrom ? [`・${designDateChangeText({ name: step.name, from: step.unseenChangeFrom, dueOn: step.dueOn }, today)}`] : []))
  if (changes.length > 0) {
    return toCaseClient(caseData, `${subject}設計日期有調整：\n${changes.join('\n')}\n\n${title}：\n${lines.join('\n')}\n看過後請在這個連結按「知道了」：\n${shareUrlAt(progressToken, 'client-todo-design-dates')}`)
  }
  return toCaseClient(caseData, `${subject}${title}：\n${lines.join('\n')}\n日期有調整會更新在這個連結，隨時可以點開看：\n${shareUrlAt(progressToken, openOnly ? openDesignAnchor : designProgressAnchor)}`)
}
