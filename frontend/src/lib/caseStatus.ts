import type { Case } from '../api/types.ts'
import { caseStage } from './attention.ts'
import { budgetGap } from './budgetGap.ts'
import { formatMoney } from './format.ts'
import { permitNotice, type PermitNotice } from './permit.ts'
import { planStatus } from './plannedDates.ts'
import type { StopFacts } from './stopDays.ts'

export const notesTitle = '業主需求與備註'

export type CaseStatusLine = { text: string; warning: boolean }

function overBudget({ budget, budgetQuote, summary }: Case): string {
  const total = summary.confirmedQuoteTotal > 0 ? summary.contractTotal : (budgetQuote?.total ?? 0)
  const gap = budgetQuote ? budgetGap(budget, total) : null
  return gap && gap.gap > 0 ? `超出業主預算 ${formatMoney(gap.gap)}` : ''
}

export function warrantyText({ warranty }: Pick<Case, 'warranty'>): string {
  if (!warranty || warranty.status === 'expiring') {
    return ''
  }
  const [from, to] = [warranty.startsOn, warranty.endsOn].map((day) => day.replaceAll('-', '/'))
  return `保固 ${from} 起至 ${to}${warranty.status === 'expired' ? '，已到期' : ''}`
}

export function quietPermit(caseData: Case): PermitNotice | null {
  if (!caseData.needsPermit) {
    return null
  }
  const stage = caseStage(caseData)
  const notice = permitNotice(caseData.permitStage, stage === 'building', stage === 'done')
  return notice.warning ? null : notice
}

export function caseWarnings(caseData: Case, today: string, stops: StopFacts): string[] {
  const plan = planStatus(caseData, today)
  const { changeOrderWarning, changeOrderPercent } = caseData.summary
  return [
    plan?.late ? plan.text : '',
    stops.extendDays > 0 ? `停工要延 ${stops.extendDays} 天` : '',
    changeOrderWarning ? `追加減 ${changeOrderPercent.toFixed(1)}%` : '',
    overBudget(caseData),
  ].filter(Boolean)
}

export function caseStatusLine(caseData: Case, today: string, stops: StopFacts): CaseStatusLine | null {
  const warnings = caseWarnings(caseData, today, stops)
  if (warnings.length > 0) {
    return { text: warnings.join('・'), warning: true }
  }
  const plan = planStatus(caseData, today)?.text || warrantyText(caseData)
  if (plan) {
    return { text: plan, warning: false }
  }
  if (caseData.notes?.trim()) {
    return { text: notesTitle, warning: false }
  }
  const { summary } = caseData
  const hasMoney = Boolean(caseData.budget && caseData.budgetQuote) || summary.approvedChangeTotal + summary.pendingChangeTotal !== 0 || Boolean(summary.designPaidTotal)
  return hasMoney || stops.count > 0 || quietPermit(caseData) ? { text: '工期與金額', warning: false } : null
}
