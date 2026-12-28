import { formatDate } from './format.ts'
import { newOnceDraft, type StudioCostDraft } from './studioCosts.ts'
import type { ExpenseInput, ExpenseMatchCandidate, ExpenseMatchLine, ExpenseMatchStatus } from '../api/types.ts'

export const expenseStatusLabels: Record<ExpenseMatchStatus, string> = {
  recorded: '已記錄',
  possible: '可能是',
  none: '沒記錄',
}

export function expenseCandidateTitle(candidate: ExpenseMatchCandidate): string {
  if (candidate.studioCostId) {
    return `工作室開銷・${candidate.payee}`
  }
  const trade = candidate.trade ? ` ${candidate.trade}` : ''
  const crew = candidate.crewName ? `（${candidate.crewName}）` : ''
  return `${candidate.caseName}・${candidate.payee}${crew}${trade}`
}

function gapText(gap: number): string {
  return gap === 0 ? '同一天' : `差 ${gap} 天`
}

export function expenseCandidateNote(candidate: ExpenseMatchCandidate): string {
  if (!candidate.paid) {
    const due = candidate.expectedPayOn ? `，預計 ${formatDate(candidate.expectedPayOn)} 付` : ''
    return `應付款（${formatDate(candidate.spentOn)} 記${due}）`
  }
  const paid = `${formatDate(candidate.paidOn || candidate.spentOn)} 付，${gapText(candidate.dayGap)}`
  return candidate.studioCostId ? paid : `已記錄的支出（${paid}）`
}

export function statementCostDraft(line: ExpenseMatchLine): StudioCostDraft {
  return { ...newOnceDraft(line.date), name: line.merchant, amount: String(line.amount) }
}

export function statementExpenseInput(line: ExpenseMatchLine): ExpenseInput {
  return {
    spentOn: line.date,
    payee: line.merchant,
    trade: '',
    amount: line.amount,
    note: '',
    paid: true,
    paidOn: line.date,
    photoIds: [],
    reimbursable: false,
    expectedPayOn: '',
    invoiceNo: '',
  }
}
