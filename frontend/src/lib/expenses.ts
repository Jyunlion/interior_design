import type { ChangeOrder, Expense, Payable, Quote, ReportAcceptedCase } from '../api/types.ts'
import { formatMoney, lineAmount, todayInTaipei } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { siteStage } from './items.ts'
import { formatDay } from './schedule.ts'
import { daysBetween } from './todos.ts'
import { tradeKey } from './tradeKey.ts'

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

export type Margin = { amount: number; percent: number | null }

export function grossMargin(contractTotal: number, expenseTotal: number): Margin {
  const amount = contractTotal - expenseTotal
  const percent = contractTotal > 0 ? Math.round((amount / contractTotal) * 1000) / 10 : null
  return { amount, percent }
}

export type CaseMargins = { estimate: Margin | null; current: Margin; completed: boolean }

export function caseMargins(contractTotal: number, estimatedCost: number, expenseTotal: number, completed: boolean): CaseMargins {
  return {
    estimate: estimatedCost > 0 ? grossMargin(contractTotal, estimatedCost) : null,
    current: grossMargin(contractTotal, expenseTotal),
    completed,
  }
}

export function currentMarginLabel(completed: boolean): string {
  return completed ? '實際毛利' : '目前・支出還沒記完'
}

export const missingEstimateLabel = '報價沒填成本'

export function withPercent(label: string, margin: Margin): string {
  return margin.percent === null ? label : `${label}（${margin.percent}%）`
}

export type EstimatedCost = { cost: number; missingCost: number }

export function estimatedCost(quotes: Quote[], changeOrders: ChangeOrder[]): EstimatedCost {
  return budgetByTrade(quotes, changeOrders, []).reduce(
    (total, trade) => ({ cost: total.cost + trade.estimatedCost, missingCost: total.missingCost + trade.missingCost }),
    { cost: 0, missingCost: 0 },
  )
}

export const untradedLabel = '未分工種'

export type TradeBudget = { trade: string; budget: number; spent: number; remaining: number; estimatedCost: number; missingCost: number }

function addTo(totals: Map<string, number>, labels: Map<string, string>, trade: string, amount: number) {
  const key = tradeKey(trade) || untradedLabel
  if (!labels.has(key)) {
    labels.set(key, trade.trim() || untradedLabel)
  }
  totals.set(key, (totals.get(key) ?? 0) + amount)
}

export function budgetByTrade(quotes: Quote[], changeOrders: ChangeOrder[], expenses: Expense[]): TradeBudget[] {
  const confirmed = quotes.filter((quote) => quote.status === 'confirmed').sort((a, b) => b.version - a.version)[0]
  if (!confirmed) {
    return []
  }
  const labels = new Map<string, string>()
  const budgets = new Map<string, number>()
  const costs = new Map<string, number>()
  const missing = new Map<string, number>()
  const approved = changeOrders.filter((order) => order.status === 'approved')
  for (const item of [...confirmed.items, ...approved.flatMap((order) => order.items)]) {
    addTo(budgets, labels, item.trade, item.amount)
    if (item.unitCost) {
      addTo(costs, labels, item.trade, lineAmount(item.quantityMilli, item.unitCost))
    } else if (item.amount > 0) {
      addTo(missing, labels, item.trade, 1)
    }
  }
  const spent = new Map<string, number>()
  for (const expense of expenses) {
    addTo(spent, labels, expense.trade, expense.amount)
  }
  const trades = new Set([...budgets.keys(), ...spent.keys()])
  return [...trades]
    .map((key) => {
      const budget = budgets.get(key) ?? 0
      const used = spent.get(key) ?? 0
      const trade = labels.get(key) ?? key
      return { trade, budget, spent: used, remaining: budget - used, estimatedCost: costs.get(key) ?? 0, missingCost: missing.get(key) ?? 0 }
    })
    .sort((a, b) => siteStage(a.trade) - siteStage(b.trade) || b.budget - a.budget || b.spent - a.spent || a.trade.localeCompare(b.trade))
}

export type PayeeDues = { payee: string; total: number; items: Payable[] }

export function payablesByPayee(payables: Payable[]): PayeeDues[] {
  const groups = new Map<string, PayeeDues>()
  for (const payable of payables) {
    const group = groups.get(payable.payee) ?? { payee: payable.payee, total: 0, items: [] }
    group.total += payable.amount
    group.items.push(payable)
    groups.set(payable.payee, group)
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.payee.localeCompare(b.payee))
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
  return [`${crewGreeting(dues.payee)}，目前還沒付給您的款項整理如下：`, ...lines, `合計 ${formatMoney(dues.total)}，確認沒問題我再安排匯款，謝謝！`].join('\n')
}

export type PaidBatch = { payee: string; paidOn: string; total: number; items: Payable[] }

export function paidBatches(paid: Payable[]): PaidBatch[] {
  const groups = new Map<string, PaidBatch>()
  for (const item of paid) {
    const key = `${item.paidOn}\u0000${item.payee}`
    const group = groups.get(key) ?? { payee: item.payee, paidOn: item.paidOn, total: 0, items: [] }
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

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function paymentNotice(batch: PaidBatch): string {
  const shown = batch.items.slice(0, paymentNoticeMaxLines)
  const lines = shown.map((item) => `・${payableLabel(item)} ${formatMoney(item.amount)}（${monthDay(item.spentOn)}）`)
  if (batch.items.length > shown.length) {
    lines.push(`…等 ${batch.items.length} 筆`)
  }
  return [`${crewGreeting(batch.payee)}，以下款項已於 ${monthDay(batch.paidOn)} 匯出，共 ${formatMoney(batch.total)}：`, ...lines, '請查收，謝謝！'].join('\n')
}

export function validPaidOn(value: string, today = todayInTaipei()): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today
}

export function expectedPayOnError(value: string, spentOn: string): string {
  return value && spentOn && value < spentOn ? '預計付款日不能早於支出日期' : ''
}

export const claimExpectedPayHint = '師傅的對帳單會顯示「預計哪天匯款」；沒填的話，對帳單寫記帳後 7 天，當天首頁會提醒你付款'

export function duePayables(payables: Payable[], today: string): Payable[] {
  return payables
    .filter((p) => p.dueOn && p.dueOn <= today)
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

export type CostVarianceRow = { trade: string; estimatedCost: number; spent: number; difference: number; missingCost: number; over: boolean }

export type CostVariance = { rows: CostVarianceRow[]; total: CostVarianceRow }

function varianceRow(trade: string, estimatedCost: number, spent: number, missingCost: number): CostVarianceRow {
  const difference = spent - estimatedCost
  return { trade, estimatedCost, spent, difference, missingCost, over: missingCost === 0 && difference > 0 }
}

export const costVarianceAnchor = 'cost-variance'

export function caseMarginPath(caseId: number, completed: boolean): string {
  return `/cases/${caseId}?tab=expenses${completed ? `#${costVarianceAnchor}` : ''}`
}

export function costVariance(trades: TradeBudget[]): CostVariance {
  const rows = trades.map((t) => varianceRow(t.trade, t.estimatedCost, t.spent, t.missingCost))
  const sum = (pick: (row: CostVarianceRow) => number) => rows.reduce((total, row) => total + pick(row), 0)
  return { rows, total: varianceRow('合計', sum((r) => r.estimatedCost), sum((r) => r.spent), sum((r) => r.missingCost)) }
}

export type AcceptedCaseMargins = { estimate: Margin | null; actual: Margin; overCost: boolean }

export function acceptedCaseMargins(c: Pick<ReportAcceptedCase, 'contractTotal' | 'contractTax' | 'estimatedCost' | 'missingCostItems' | 'expenseTotal'>): AcceptedCaseMargins {
  const revenue = c.contractTotal - (c.contractTax ?? 0)
  const estimate = c.estimatedCost > 0 ? grossMargin(revenue, c.estimatedCost) : null
  return {
    estimate,
    actual: grossMargin(revenue, c.expenseTotal),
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
    missingCostItems: sum((c) => c.missingCostItems),
    uncostedCases: cases.filter((c) => c.estimatedCost === 0).length,
  }
  const margins = acceptedCaseMargins(totals)
  if (totals.uncostedCases > 0) {
    return { ...totals, ...margins, estimate: null, overCost: false }
  }
  return { ...totals, ...margins }
}
