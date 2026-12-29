import type { Case, DesignStage, DesignStageStep, DesignStageStepKey } from '../api/types.ts'
import { bookMeetingPath, caseVisitsPath, firstMeetingPath } from './agendaPath.ts'
import { monthDay } from './dateText.ts'
import { finalPath } from './listEntry.ts'
import { quotePath } from './quoteLinks.ts'
import { needsPath, estimatePath } from './casePlaces.ts'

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

export type DesignStepTarget = { to: string } | { tab: string }

export function visibleDesignStage(caseData: Case): DesignStage | null {
  return caseData.archivedAt ? null : (caseData.designStage ?? null)
}

export function isSkippedStep({ state }: DesignStageStep): boolean {
  return state === 'passed' || state === 'skipped'
}

export function leftBehind({ steps, next, building }: DesignStage): DesignStageStep[] {
  const nextAt = steps.findIndex(({ key }) => key === next)
  return building ? [] : steps.filter(({ state, on }, index) => state === 'passed' || (state === 'todo' && !on && index < nextAt))
}

export function designStepTarget(caseId: number, step: DesignStageStep): DesignStepTarget {
  switch (step.key) {
    case 'meet':
      if (step.unsent) {
        return { to: caseVisitsPath(caseId) }
      }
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

export function openQuoteId({ steps }: DesignStage): number | undefined {
  return steps.find(({ key, targetId }) => (key === 'quote' || key === 'sign') && targetId)?.targetId
}

export function nextStepText(step: DesignStageStep, intakeAnswered = false): string {
  if (step.key === 'proposal' && step.state === 'asked') {
    return '照業主的意見改設計提案'
  }
  if (step.unsent) {
    return '把見面時間傳給業主'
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

export function noNextStepText({ clientTurn }: Pick<DesignStage, 'clientTurn'>): string {
  return clientTurn ? '等業主回覆' : '先處理上面列的事'
}
