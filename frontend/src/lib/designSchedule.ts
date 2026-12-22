import type { DesignStep, DesignStepProof, ShareDesignStep } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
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
  return steps.filter((step) => !step.doneAt && step.dueOn < today)
}

export function suggestedSteps(steps: DesignStep[]): DesignStep[] {
  return steps.filter((step) => !step.doneAt && step.proof)
}

export function laterOpenSteps(steps: DesignStep[], id: number): DesignStep[] {
  return steps.slice(steps.findIndex((step) => step.id === id) + 1).filter((step) => !step.doneAt)
}

export function designerStepDate(step: DesignStep, today: string): string {
  const day = formatDay(step.dueOn)
  if (step.doneAt) {
    return `${day}・已完成`
  }
  const late = daysBetween(step.dueOn, today)
  const state = late > 0 ? `・已過 ${late} 天` : late === 0 ? '・今天' : ''
  const changed = step.changedFrom ? `・原訂 ${formatDay(step.changedFrom)}` : ''
  return `${day}${state}${changed}`
}

export function designScheduleMessage(caseData: MessageCase, steps: DesignStep[], today: string): string {
  const shared = steps.map(toClientStep)
  const current = currentStepIndex(shared)
  const lines = shared.map((step, index) => {
    const mark = step.done ? '✓ ' : index === current ? '▶ ' : '・'
    return `${mark}${step.name}：${clientStepDate(step, today)}`
  })
  return `${clientGreeting(caseData)}，「${caseData.name}」的設計時程：\n${lines.join('\n')}\n日期有調整會更新在這個連結，隨時可以點開看：`
}
