import type { DesignDateChange, DesignSchedule, DesignStep, DesignStepProof, ShareDesignStep } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { formatShortDate } from './format.ts'
import { formatDay } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const designStepNameLimit = 30

export const designStepProofLabels: Record<DesignStepProof, string> = {
  measured: '已有丈量尺寸',
  proposal_sent: '提案已傳給業主',
  revision_chosen: '業主已選定修改後的提案',
  quote_confirmed: '報價已確認',
}

export function toClientStep(step: DesignStep): ShareDesignStep {
  return { name: step.name, dueOn: step.dueOn, changedFrom: step.changedFrom, done: step.doneAt !== null }
}

export function isOpenStep(step: DesignStep): boolean {
  return !step.doneAt && !step.skippedAt
}

export function clientVisibleSteps({ steps, started }: Pick<DesignSchedule, 'steps' | 'started'>): DesignStep[] {
  return started ? steps.filter((step) => isOpenStep(step) && !step.proof) : steps.filter((step) => !step.skippedAt)
}

export function designDateChangeText({ name, from, dueOn }: Omit<DesignDateChange, 'stepId'>): string {
  return `${name}：${formatDay(from)}改到 ${formatDay(dueOn)}`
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

export function designScheduleMessage(caseData: MessageCase, schedule: Pick<DesignSchedule, 'steps' | 'started'>, today: string): string {
  const visible = clientVisibleSteps(schedule)
  const shared = visible.map(toClientStep)
  const current = currentStepIndex(shared)
  const lines = shared.map((step, index) => {
    const mark = step.done ? '✓ ' : index === current && !schedule.started ? '▶ ' : '・'
    return `${mark}${step.name}：${clientStepDate(step, today)}`
  })
  const greeting = `${clientGreeting(caseData)}，「${caseData.name}」的`
  const title = schedule.started ? '還在進行的設計' : '設計時程'
  const changes = visible.flatMap((step) => (step.unseenChangeFrom ? [`・${designDateChangeText({ name: step.name, from: step.unseenChangeFrom, dueOn: step.dueOn })}`] : []))
  if (changes.length > 0) {
    return `${greeting}設計日期有調整：\n${changes.join('\n')}\n\n${title}：\n${lines.join('\n')}\n看過後請在這個連結按「知道了」：`
  }
  return `${greeting}${title}：\n${lines.join('\n')}\n日期有調整會更新在這個連結，隨時可以點開看：`
}
