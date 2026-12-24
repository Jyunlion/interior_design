import type { Case, DesignStage, DesignStageStep, DesignStageStepKey, DesignStageStepState } from '../api/types.ts'
import { bookMeetingPath, firstMeetingPath } from './agendaPath.ts'
import { estimatePath } from './estimates.ts'
import { finalPath } from './listEntry.ts'
import { needsPath } from './needs.ts'
import { quotePath } from './quoteLinks.ts'
import { monthDay } from './moneyLineState.ts'
import { formatDay } from './schedule.ts'

export const designStageStepNames: Record<DesignStageStepKey, string> = {
  meet: '見面',
  estimate: '概算',
  agreement: '委託',
  measure: '丈量',
  needs: '需求',
  proposal: '提案',
  choices: '插座櫃體選材',
  quote: '報價',
  sign: '簽約',
}

const startTexts: Record<DesignStageStepKey, string> = {
  meet: '約見面',
  estimate: '抓概算',
  agreement: '準備設計委託單',
  measure: '丈量現場',
  needs: '整理需求清單',
  proposal: '做設計提案',
  choices: '定插座、櫃體和選材',
  quote: '做報價單',
  sign: '等業主簽約',
}

const sendTexts: Partial<Record<DesignStageStepKey, string>> = {
  estimate: '把概算傳給業主',
  agreement: '把設計委託單傳給業主',
  needs: '把需求清單傳給業主',
  proposal: '把設計提案傳給業主',
  choices: '把插座、櫃體、選材傳給業主',
  quote: '把報價單傳給業主',
}

const stateTexts: Record<DesignStageStepState, string> = {
  todo: '還沒開始',
  draft: '還沒傳給業主',
  unsent: '還沒傳給業主',
  asked: '業主請你修改',
  waiting: '等業主回覆',
  done: '完成',
  passed: '略過',
  skipped: '不需要',
}

export type DesignStepTarget = { to: string } | { tab: string }

export function visibleDesignStage(caseData: Case): DesignStage | null {
  return caseData.archivedAt ? null : (caseData.designStage ?? null)
}

export function isSettledStep({ state }: DesignStageStep): boolean {
  return state === 'done' || state === 'passed' || state === 'skipped'
}

export function designStepStatus({ state, on }: DesignStageStep): string {
  return on && state === 'todo' ? formatDay(on) : stateTexts[state]
}

export function designStepTarget(caseId: number, step: DesignStageStep): DesignStepTarget {
  switch (step.key) {
    case 'meet':
      return step.state === 'done' ? { tab: 'meetings' } : { to: step.on ? firstMeetingPath(caseId) : bookMeetingPath(caseId) }
    case 'estimate':
      return { to: estimatePath(caseId) }
    case 'agreement':
      return step.targetId ? { to: `/design-agreements/${step.targetId}` } : { tab: 'design-agreement' }
    case 'measure':
      return { to: `/cases/${caseId}/measurements` }
    case 'needs':
      return { to: needsPath(caseId) }
    case 'proposal':
      return step.targetId ? { to: `/proposals/${step.targetId}` } : { tab: 'proposals' }
    case 'choices':
      return { to: finalPath(caseId) }
    default:
      return step.targetId ? { to: quotePath(step.targetId, caseId) } : { tab: 'quotes' }
  }
}

export function nextStepText(step: DesignStageStep, intakeAnswered = false): string {
  if (step.key === 'proposal' && step.state === 'asked') {
    return '照業主的意見改設計提案'
  }
  if (step.on) {
    const day = `${monthDay(step.on)} ${designStageStepNames[step.key]}`
    return step.key === 'meet' ? `${day}，看${intakeAnswered ? '還' : ''}要問的問題` : day
  }
  return (step.state === 'draft' && sendTexts[step.key]) || startTexts[step.key]
}

export function bookedLater({ steps, next }: DesignStage): DesignStageStep | undefined {
  const nextOn = steps.find(({ key }) => key === next)?.on
  return steps.find(({ key, state, on }) => on && state === 'todo' && key !== next && on !== nextOn)
}

export function nextStepLabel({ building }: Pick<DesignStage, 'building'>): string {
  return building ? '報價還沒簽：' : '下一步：'
}

export function noNextStepText({ clientTurn, dismissed }: Pick<DesignStage, 'clientTurn' | 'dismissed'>): string {
  if (dismissed) {
    return '報價不需要'
  }
  return clientTurn ? '等業主回覆' : '先處理上面列的事'
}
