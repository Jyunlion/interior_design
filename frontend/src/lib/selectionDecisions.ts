import type { OpenDecision, SelectionDecision } from '../api/types.ts'
import { addDays, formatDay } from './schedule.ts'
import { soonDays } from './selectionOrders.ts'
import { selectionTitle, type SelectionGroup } from './selections.ts'

export function datedDecisions(decisions: OpenDecision[] = []): OpenDecision[] {
  return decisions.filter((decision) => decision.by)
}

export function dueDecisions(decisions: OpenDecision[] | undefined, today: string): OpenDecision[] {
  return datedDecisions(decisions).filter((decision) => decision.by <= addDays(today, soonDays))
}

export function firstDecideDay(decisions: OpenDecision[] | undefined): string | undefined {
  return datedDecisions(decisions)[0]?.by
}

export function decisionLine(decision: OpenDecision, today: string): string {
  return `${selectionTitle(decision)} ${formatDay(decision.by)}${decision.by < today ? '就該決定了' : '前要決定'}`
}

export function dueDecisionText(decisions: OpenDecision[] | undefined, today: string): string {
  const due = dueDecisions(decisions, today)
  if (due.length === 0) {
    return ''
  }
  return due.length === 1 ? decisionLine(due[0], today) : `${due.length} 項選材要決定，最早 ${formatDay(due[0].by)}`
}

export function firstToDecide(groups: SelectionGroup[]): SelectionGroup[] {
  const day = (group: SelectionGroup) => group.options[0].decision?.by || '9999-12-31'
  return [...groups].sort((a, b) => day(a).localeCompare(day(b)))
}

export function whyNoDecideDay({ source, crewSupplied, trade, crewStartsOn }: SelectionDecision): string {
  if (source === 'cleared') {
    return '您取消了期限'
  }
  if (crewSupplied) {
    return '師傅自備'
  }
  if (!trade) {
    return '沒設工種'
  }
  return crewStartsOn ? '材料庫沒填交期' : `還沒排${trade}進場`
}
