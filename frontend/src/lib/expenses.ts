import type { CaseMargin, Expense, Payable, PayablePerson, ReportAcceptedCase, TradeProfit } from '../api/types.ts'
import { monthDay, formatDay } from './dateText.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { toCrew } from './myWords.ts'
import { daysBetween } from './todos.ts'
import type { Margin } from './profitDrop.ts'
import { grossMargin } from './profitDrop.ts'

export type PayeeTotal = { payee: string; total: number; count: number }

export function totalsByPayee(expenses: Expense[]): PayeeTotal[] {
  const totals = new Map<string, PayeeTotal>()
  for (const expense of expenses) {
    const current = totals.get(expense.payee) ?? { payee: expense.payee, total: 0, count: 0 }
    totals.set(expense.payee, { ...current, total: current.total + expense.amount, count: current.count + 1 })
  }
  return [...totals.values()].sort((a, b) => b.total - a.total || a.payee.localeCompare(b.payee))
}

export function costExpenses(expenses: Expense[]): Expense[] {
  return expenses.filter((expense) => !expense.reimbursable)
}

export type AdvanceTotals = { total: number; unbilled: number; unbilledCount: number }

export function advanceTotals(expenses: Expense[]): AdvanceTotals {
  const totals = { total: 0, unbilled: 0, unbilledCount: 0 }
  for (const expense of expenses) {
    if (!expense.reimbursable) {
      continue
    }
    totals.total += expense.amount
    if (expense.advanceId === null) {
      totals.unbilled += expense.amount
      totals.unbilledCount++
    }
  }
  return totals
}

export type ExpectedMargin = Margin & { atMost: boolean }

export function expectedMargin(revenue: number, cost: number, atMost: boolean): ExpectedMargin | null {
  const knownEnough = atMost ? cost > 0 : cost !== 0
  return knownEnough ? { ...grossMargin(revenue, cost), atMost } : null
}

export const quotedMarginName = '報價毛利'

export function marginTitle(name: string, margin: ExpectedMargin): string {
  return withPercent(margin.atMost ? `${name}最多` : name, margin)
}

export const missingEstimateLabel = '報價沒填成本'

export function withPercent(label: string, margin: Margin): string {
  return margin.percent === null ? label : `${label}（${margin.percent}%）`
}

export type PayeeDues = { key: string; payee: string; total: number; items: Payable[]; person?: PayablePerson }

const whoOf = ({ person, payee }: Payable) => ({ key: person?.key ?? payee, payee: person?.name ?? payee, person })

export function payablesByPayee(payables: Payable[]): PayeeDues[] {
  const groups = new Map<string, PayeeDues>()
  for (const payable of payables) {
    const who = whoOf(payable)
    const group = groups.get(who.key) ?? { ...who, total: 0, items: [] }
    group.total += payable.amount
    group.items.push(payable)
    groups.set(who.key, group)
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.payee.localeCompare(b.payee))
}

export function namesakeText({ payee, items, person }: Pick<PayeeDues, 'payee' | 'items' | 'person'>): string {
  if (!person?.namesakes) {
    return ''
  }
  const works = [...new Set(items.map(({ caseName, trade }) => [caseName, trade].filter(Boolean).join('・')))]
  return `不只一位叫${payee}，這是${works[0]}${works.length > 1 ? `等 ${works.length} 處` : ''}的那位`
}

export const payableNoteMaxChars = 20

function shortNote(note: string): string {
  const chars = Array.from(note.trim().replace(/\s+/g, ' '))
  return chars.length > payableNoteMaxChars ? `${chars.slice(0, payableNoteMaxChars).join('')}…` : chars.join('')
}

function payableLabel(item: Payable): string {
  return [item.caseName, item.trade, shortNote(item.note ?? '')].filter(Boolean).join(' ')
}

export function payableMessage(dues: PayeeDues): string {
  const lines = dues.items.map((item) => `・${payableLabel(item)} ${formatDay(item.spentOn)} ${formatMoney(item.amount)}`)
  return toCrew(dues.payee, ['目前還沒付給您的款項整理如下：', ...lines, `合計 ${formatMoney(dues.total)}，確認沒問題我再安排匯款，謝謝！`].join('\n'), undefined, '')
}

export type PaidBatch = { payee: string; paidOn: string; total: number; items: Payable[]; byCash?: boolean; person?: PayablePerson }

export function paidBatches(paid: Payable[]): (PaidBatch & { key: string })[] {
  const groups = new Map<string, PaidBatch & { key: string }>()
  for (const item of paid) {
    const who = whoOf(item)
    const key = `${item.paidOn}|${who.key}`
    const group = groups.get(key) ?? { ...who, key, paidOn: item.paidOn, total: 0, items: [] }
    group.total += item.amount
    group.items.push(item)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.total - a.total || a.payee.localeCompare(b.payee))
}

export function expensePayable(caseName: string, expense: Expense): Payable {
  return {
    expenseId: expense.id,
    caseId: expense.caseId,
    caseName,
    payee: expense.payee,
    trade: expense.trade,
    amount: expense.amount,
    spentOn: expense.spentOn,
    paidOn: expense.paidOn,
    note: expense.note,
  }
}

export function paidBatchOf(items: Payable[], paidOn: string): PaidBatch {
  return {
    payee: items[0]?.payee ?? '',
    paidOn,
    total: items.reduce((sum, item) => sum + item.amount, 0),
    items: items.map((item) => ({ ...item, paidOn })),
  }
}

export const paymentNoticeMaxLines = 8

export function paymentNotice(batch: PaidBatch): string {
  const shown = batch.items.slice(0, paymentNoticeMaxLines)
  const lines = shown.map((item) => `・${payableLabel(item)} ${formatMoney(item.amount)}（${monthDay(item.spentOn)}）`)
  if (batch.items.length > shown.length) {
    lines.push(`…等 ${batch.items.length} 筆`)
  }
  const [paid, thanks] = batch.byCash ? ['付現金給您', '謝謝！'] : ['匯出', '請查收，謝謝！']
  return toCrew(batch.payee, [`以下款項已於 ${monthDay(batch.paidOn)} ${paid}，共 ${formatMoney(batch.total)}：`, ...lines, thanks].join('\n'), undefined, '')
}

export function validPaidOn(value: string, today = todayInTaipei()): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today
}

export function expectedPayOnError(value: string, spentOn: string): string {
  return value && spentOn && value < spentOn ? '預計付款日不能早於支出日期' : ''
}

export const claimExpectedPayHint = '師傅的對帳單會顯示「預計哪天匯款」；沒填的話，對帳單寫記帳後 7 天，當天首頁會提醒你付款'

export function isPayableDue({ dueOn }: Pick<Payable, 'dueOn'>, day: string): boolean {
  return Boolean(dueOn && dueOn <= day)
}

export function duePayables(payables: Payable[], today: string): Payable[] {
  return payables
    .filter((payable) => isPayableDue(payable, today))
    .sort((a, b) => (a.dueOn ?? '').localeCompare(b.dueOn ?? '') || a.spentOn.localeCompare(b.spentOn) || a.expenseId - b.expenseId)
}

export function duePayableText(payable: Payable, today: string): string {
  if (!payable.expectedPayOn && payable.claimRecordedOn) {
    return `師傅請款記帳已 ${daysBetween(payable.claimRecordedOn, today)} 天、還沒付`
  }
  const expectedPayOn = payable.expectedPayOn ?? ''
  const late = daysBetween(expectedPayOn, today)
  return `預計 ${monthDay(expectedPayOn)}、${late > 0 ? `已過 ${late} 天` : '就是今天'}`
}

export type CostVarianceRow = { trade: string; estimatedCost: number; spent: number; difference: number; missingCost: number; over: boolean; waiting: boolean }

export type CostVariance = { rows: CostVarianceRow[]; total: CostVarianceRow }

function varianceRow(trade: string, estimatedCost: number, spent: number, missingCost: number, waiting: boolean): CostVarianceRow {
  const difference = spent - estimatedCost
  return { trade, estimatedCost, spent, difference, missingCost, over: missingCost === 0 && difference > 0, waiting: waiting && difference < 0 }
}

export const costVarianceAnchor = 'cost-variance'

type VarianceTrade = Pick<TradeProfit, 'trade' | 'estimatedCost' | 'spent' | 'missingCost'> & Partial<Pick<TradeProfit, 'pendingClaims' | 'agreedLeft'>>

export function costVariance(trades: VarianceTrade[]): CostVariance {
  const rows = trades.map((t) => varianceRow(t.trade, t.estimatedCost, t.spent, t.missingCost, t.spent === 0 || (t.pendingClaims ?? 0) + (t.agreedLeft ?? 0) > 0))
  const sum = (pick: (row: CostVarianceRow) => number) => rows.reduce((total, row) => total + pick(row), 0)
  return { rows, total: varianceRow('合計', sum((r) => r.estimatedCost), sum((r) => r.spent), sum((r) => r.missingCost), rows.some((r) => r.waiting)) }
}

export type Deduction = { name: string; amount: number }

export const costsToCome = '還沒記的支出'

export type AcceptedCaseMargins = { estimate: ExpectedMargin | null; actual: Margin; complete: boolean; overCost: boolean; quotedDeductions: Deduction[]; actualDeductions: Deduction[] }

export function acceptedCaseMargins(c: Pick<ReportAcceptedCase, 'contractTotal' | 'contractTax' | 'estimatedCost' | 'missingCostItems' | 'expenseTotal' | 'finishedCost' | 'costsIncomplete'>): AcceptedCaseMargins {
  const revenue = c.contractTotal - (c.contractTax ?? 0)
  const estimate = expectedMargin(revenue, c.estimatedCost, c.missingCostItems > 0)
  const { complete, margin, waiting } = finishedMargin(revenue, { ...c, atMost: c.costsIncomplete })
  const deductions = (parts: Deduction[]) => [{ name: '營業稅', amount: c.contractTax ?? 0 }, ...parts].filter(({ name, amount }) => amount > 0 || name === '成本' || name === '支出')
  return {
    estimate,
    actual: complete ? margin : { ...margin, percent: null },
    complete,
    quotedDeductions: deductions([{ name: '成本', amount: c.estimatedCost }]),
    actualDeductions: deductions([
      { name: '支出', amount: c.expenseTotal },
      { name: costsToCome, amount: waiting },
    ]),
    overCost: estimate !== null && c.missingCostItems === 0 && c.expenseTotal > c.estimatedCost,
  }
}

export type AcceptedCaseTotals = AcceptedCaseMargins & { contractTotal: number; contractTax: number; estimatedCost: number; expenseTotal: number; missingCostItems: number; uncostedCases: number }

export function acceptedCaseTotals(cases: ReportAcceptedCase[]): AcceptedCaseTotals {
  const sum = (pick: (c: ReportAcceptedCase) => number) => cases.reduce((total, c) => total + pick(c), 0)
  const totals = {
    contractTotal: sum((c) => c.contractTotal),
    contractTax: sum((c) => c.contractTax ?? 0),
    estimatedCost: sum((c) => c.estimatedCost),
    expenseTotal: sum((c) => c.expenseTotal),
    finishedCost: sum((c) => c.finishedCost ?? c.expenseTotal),
    costsIncomplete: cases.some((c) => c.costsIncomplete),
    missingCostItems: sum((c) => c.missingCostItems),
    uncostedCases: cases.filter((c) => c.estimatedCost === 0).length,
  }
  const margins = acceptedCaseMargins(totals)
  if (totals.uncostedCases > 0) {
    return { ...totals, ...margins, estimate: null, overCost: false }
  }
  return { ...totals, ...margins }
}

export type FinishedMargin = { complete: boolean; margin: Margin; waiting: number; unrecordedTrades: string[] }

type Finished = { expenseTotal: number; finishedCost?: number; unrecordedTrades?: string[]; atMost?: boolean }

export function finishedMargin(revenue: number, { expenseTotal, finishedCost = expenseTotal, unrecordedTrades = [], atMost = false }: Finished): FinishedMargin {
  return { complete: finishedCost <= expenseTotal && unrecordedTrades.length === 0 && !atMost, margin: grossMargin(revenue, finishedCost), waiting: finishedCost - expenseTotal, unrecordedTrades }
}

export const unfinishedCostsText = '支出還沒記齊'

export const unfinishedMarginLabel = `毛利（${unfinishedCostsText}）`

export type MarginRow = { note: string; figure: ExpectedMargin | null }

function missingCostNote({ unknownTrades, materialTrades = [] }: Pick<CaseMargin, 'unknownTrades' | 'materialTrades'>): string {
  if (unknownTrades > 0) {
    return `少算 ${unknownTrades} 個工種`
  }
  return materialTrades.length > 0 ? '材料費未齊' : ''
}

export function marginRow(margin: CaseMargin): MarginRow {
  const revenue = margin.contractTotal - (margin.contractTax ?? 0)
  if (!margin.completed) {
    return { note: ['預估毛利', missingCostNote(margin)].filter(Boolean).join('・'), figure: expectedMargin(revenue, margin.expectedCost, margin.atMost ?? false) }
  }
  const finished = finishedMargin(revenue, margin)
  if (!finished.complete) {
    return { note: [unfinishedCostsText, missingCostNote({ ...margin, unknownTrades: 0 })].filter(Boolean).join('・'), figure: { amount: finished.margin.amount, percent: null, atMost: false } }
  }
  const quoted = expectedMargin(revenue, margin.estimatedCost, (margin.missingCostItems ?? 0) > 0)
  const comparison = missingCostNote({ ...margin, unknownTrades: 0 }) || (quoted?.percent != null ? `報價${quoted.atMost ? '最多' : ''} ${quoted.percent}%` : '')
  return { note: ['實際毛利', comparison].filter(Boolean).join('・'), figure: { ...grossMargin(revenue, margin.expenseTotal), atMost: false } }
}
