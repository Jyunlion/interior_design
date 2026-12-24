import type { ConstructionContractInput, ContractFacts, ContractInstallment } from '../api/types.ts'
import { triggerName } from './billingTrigger.ts'
import { parseWholeNumber } from './format.ts'
import { weekdayLabels } from './workCalendar.ts'

export const maxClauses = 20
export const clauseTitleLimit = 30
export const clauseBodyLimit = 1000

const maxReviewDays = 60
const maxPayDays = 90
const maxDelayPerMille = 100
const basisPointsPerMille = 10

export type DraftClause = { key: number; title: string; body: string }

export type ContractDraft = {
  reviewDays: string
  payDays: string
  delayPerMille: string
  delayCapPercent: string
  clientAddress: string
  clauses: DraftClause[]
}

export type ContractNumber = 'reviewDays' | 'payDays' | 'delayPerMille' | 'delayCapPercent'

export type ContractField = ContractNumber | 'clientAddress' | 'clauses' | `clause-${number}`

export type ContractProblem = { field: ContractField; message: string }

let lastKey = 0

export function newClause(title = '', body = ''): DraftClause {
  lastKey += 1
  return { key: lastKey, title, body }
}

export function toContractDraft(contract: ConstructionContractInput): ContractDraft {
  return {
    reviewDays: String(contract.reviewDays),
    payDays: String(contract.payDays),
    delayPerMille: String(contract.delayBasisPoints / basisPointsPerMille),
    delayCapPercent: String(contract.delayCapPercent),
    clientAddress: contract.clientAddress,
    clauses: contract.clauses.map((clause) => newClause(clause.title, clause.body)),
  }
}

function wholeUpTo(text: string, highest: number): number | null {
  const value = text.trim() === '' ? 0 : parseWholeNumber(text)
  return value !== null && value >= 0 && value <= highest ? value : null
}

function basisPointsOf(text: string): number | null {
  const normalized = text.normalize('NFKC').trim()
  if (normalized === '') {
    return 0
  }
  return /^\d{1,3}(\.\d)?$/.test(normalized) && Number(normalized) <= maxDelayPerMille ? Math.round(Number(normalized) * basisPointsPerMille) : null
}

export function toContractInput(draft: ContractDraft): ConstructionContractInput {
  return {
    reviewDays: wholeUpTo(draft.reviewDays, maxReviewDays) ?? 0,
    payDays: wholeUpTo(draft.payDays, maxPayDays) ?? 0,
    delayBasisPoints: basisPointsOf(draft.delayPerMille) ?? 0,
    delayCapPercent: wholeUpTo(draft.delayCapPercent, 100) ?? 0,
    clientAddress: draft.clientAddress,
    clauses: draft.clauses.map(({ title, body }) => ({ title, body })),
  }
}

export function contractProblem(draft: ContractDraft): ContractProblem | null {
  if (wholeUpTo(draft.reviewDays, maxReviewDays) === null) {
    return { field: 'reviewDays', message: `請填 0 到 ${maxReviewDays} 的整數` }
  }
  if (!wholeUpTo(draft.payDays, maxPayDays)) {
    return { field: 'payDays', message: `請填 1 到 ${maxPayDays} 的整數` }
  }
  if (basisPointsOf(draft.delayPerMille) === null) {
    return { field: 'delayPerMille', message: '請填 0 到 100，例如 1 或 0.5' }
  }
  if (wholeUpTo(draft.delayCapPercent, 100) === null) {
    return { field: 'delayCapPercent', message: '請填 0 到 100 的整數' }
  }
  if (draft.clauses.length === 0) {
    return { field: 'clauses', message: '至少要有一條條款' }
  }
  const unfinished = draft.clauses.findIndex((clause) => !clause.title.trim() || !clause.body.trim())
  return unfinished < 0 ? null : { field: `clause-${draft.clauses[unfinished].key}`, message: `第 ${unfinished + 1} 條要有標題和內容，用不到就刪除` }
}

export function installmentMoment({ after, trade, retentionMonths }: Pick<ContractInstallment, 'after' | 'trade' | 'retentionMonths'>): string {
  if (retentionMonths > 0) {
    return `驗收後 ${retentionMonths} 個月`
  }
  return after ? `${triggerName({ kind: after, trade })}後` : ''
}

export function installmentGap({ total, installments }: Pick<ContractFacts, 'total' | 'installments'>): number {
  const gap = total - installments.reduce((sum, installment) => sum + installment.amount, 0)
  return Math.abs(gap) <= installments.length ? 0 : gap
}

export function workDaysText({ offWeekdays, workOnHolidays, workHours }: Pick<ContractFacts, 'offWeekdays' | 'workOnHolidays' | 'workHours'>): string {
  const working = [1, 2, 3, 4, 5, 6, 0].filter((weekday) => !(offWeekdays ?? []).includes(weekday))
  const first = [1, 2, 3, 4, 5, 6, 0].indexOf(working[0])
  const together = working.every((weekday, index) => weekday === [1, 2, 3, 4, 5, 6, 0][first + index])
  const days = working.length === 7 ? '每天' : working.length > 2 && together ? `週${weekdayLabels[working[0]]}到週${weekdayLabels[working[working.length - 1]]}` : `週${working.map((weekday) => weekdayLabels[weekday]).join('、')}`
  return [working.length > 0 ? days : '', workOnHolidays ? '' : '國定假日不施工', workHours.trim()].filter(Boolean).join('，')
}

export function delayPenalty({ delayBasisPoints, delayCapPercent }: Pick<ConstructionContractInput, 'delayBasisPoints' | 'delayCapPercent'>, total: number): { perDay: number; cap: number } | null {
  if (delayBasisPoints === 0 || delayCapPercent === 0) {
    return null
  }
  return { perDay: Math.round((total * delayBasisPoints) / 10_000), cap: Math.round((total * delayCapPercent) / 100) }
}

export function perMilleText(basisPoints: number): string {
  return `千分之 ${basisPoints / basisPointsPerMille}`
}
