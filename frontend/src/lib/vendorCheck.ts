import type { ExpenseInput, VendorAsk, VendorCheckInput, VendorCheckPayInput, VendorLine, VendorOrder, VendorPayMethod, VendorStatement, VendorSummary } from '../api/types.ts'
import { monthDay } from './dateText.ts'
import { formatMoney } from './format.ts'
import { toVendor } from './myWords.ts'

export const vendorCheckPath = '/money/vendors'

export const payMethodLabels: Record<VendorPayMethod, string> = { transfer: '轉帳', cash: '現金', cheque: '支票' }
export const payMethods: VendorPayMethod[] = ['transfer', 'cash', 'cheque']

const statementsArriveUntil = 10

export function statementMonth(today: string): string {
  return Number(today.slice(8)) <= statementsArriveUntil ? shiftMonth(today.slice(0, 7), -1) : today.slice(0, 7)
}

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7)
}

export function validMonth(month: string | null): month is string {
  return month !== null && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)
}

export function monthTitle(month: string): string {
  return `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`
}

export function vendorPagePath(month: string, vendor = ''): string {
  return `${vendorCheckPath}?${new URLSearchParams(vendor ? { month, vendor } : { month }).toString()}`
}

export type Difference = { key: string; by: number; short: string; ask: string }

export type CheckMath = {
  payable: VendorLine[]
  sum: number
  gap: number | null
  differences: Difference[]
  unexplained: number
  matches: boolean
}

const plainName = (item: string, trade: string) => item || (trade ? `${trade}材料` : '材料')

export function lineName(line: Pick<VendorLine, 'item' | 'trade'>): string {
  return plainName(line.item, line.trade)
}

function whereAndWhat(line: VendorLine): string {
  return `${[monthDay(line.spentOn), line.site].filter(Boolean).join(' ')}「${lineName(line)}」`
}

export function billedTwice(line: Pick<VendorLine, 'amount' | 'vendorAmount'>): boolean {
  return line.vendorAmount === line.amount * 2
}

function differenceOf(line: VendorLine): Difference | null {
  const billed = line.vendorAmount ?? line.amount
  const name = whereAndWhat(line)
  const key = `line-${line.expenseId}`
  if (!line.ticked) {
    return null
  }
  if (line.paidOn) {
    return { key, by: billed, short: `${name}已經付過了`, ask: `${name}：${monthDay(line.paidOn)} 已經付過，帳單又列了 ${formatMoney(billed)}` }
  }
  if (billed === line.amount) {
    return null
  }
  const amounts = `帳單 ${formatMoney(billed)}，我這邊是 ${formatMoney(line.amount)}`
  return { key, by: billed - line.amount, short: `${name}${billedTwice(line) ? '列了兩次' : '金額不同'}`, ask: `${name}：${amounts}${billedTwice(line) ? '，是不是列了兩次？' : ''}` }
}

function questionOf(ask: VendorAsk, index: number): Difference {
  const name = `${ask.on ? `${monthDay(ask.on)} ` : ''}${ask.what ? `「${ask.what}」` : '有一筆'}`
  return { key: `ask-${index}`, by: ask.amount, short: `${name}我這邊沒有`, ask: `${name} ${formatMoney(ask.amount)}：我這邊找不到，請問是送到哪個工地？` }
}

export function checkMath({ lines, asks, total }: Pick<VendorStatement, 'lines' | 'asks' | 'total'>): CheckMath {
  const payable = lines.filter((line) => line.ticked && !line.paidOn)
  const sum = payable.reduce((money, { amount }) => money + amount, 0)
  const gap = total === null ? null : total - sum
  const differences = [...lines.map(differenceOf).filter((difference) => difference !== null), ...asks.map(questionOf)]
  const explained = differences.reduce((money, { by }) => money + by, 0)
  return { payable, sum, gap, differences, unexplained: gap === null ? 0 : gap - explained, matches: gap === 0 && payable.length > 0 }
}

export function vendorQuestion(statement: VendorStatement): string {
  const { sum, gap, differences, unexplained } = checkMath(statement)
  const month = `${Number(statement.month.slice(5))} 月`
  const total = statement.total ?? 0
  const intro = `${month}的帳單我對過了，帳單合計 ${formatMoney(total)}，我這邊對到 ${formatMoney(sum)}，差 ${formatMoney(Math.abs(gap ?? 0))}，想請您幫忙看一下：`
  const rows = differences.map(({ ask }, index) => `${index + 1}. ${ask}`)
  const rest = unexplained === 0 ? [] : [differences.length > 0 ? `另外還差 ${formatMoney(Math.abs(unexplained))} 找不到是哪一筆，方便的話請傳明細給我。` : '我找不到是哪一筆，方便的話請傳明細給我。']
  return toVendor(statement.vendor, [intro, ...rows, ...rest, '確認後我就安排付款，謝謝！'].join('\n'))
}

export function toSave({ vendor, month, total, lines, asks }: VendorStatement): VendorCheckInput {
  return {
    vendor,
    month,
    total,
    asks,
    lines: lines.filter(({ ticked, vendorAmount }) => ticked || vendorAmount !== null).map(({ expenseId, ticked, vendorAmount }) => ({ expenseId, ticked, vendorAmount })),
  }
}

export function toPay(statement: VendorStatement, method: VendorPayMethod, paidOn: string): VendorCheckPayInput {
  const { payable, sum } = checkMath(statement)
  return { vendor: statement.vendor, month: statement.month, total: sum, paidOn, method, expenses: payable.map(({ expenseId, amount }) => ({ id: expenseId, amount })) }
}

export type LineGroups = { now: VendorLine[]; earlier: VendorLine[]; paid: VendorLine[] }

export function groupLines({ lines, month }: Pick<VendorStatement, 'lines' | 'month'>): LineGroups {
  const unpaid = lines.filter(({ paidOn }) => !paidOn)
  return {
    now: unpaid.filter(({ spentOn }) => spentOn.slice(0, 7) >= month),
    earlier: unpaid.filter(({ spentOn }) => spentOn.slice(0, 7) < month),
    paid: lines.filter(({ paidOn }) => paidOn),
  }
}

export function usualTrade({ lines, orders }: Pick<VendorStatement, 'lines' | 'orders'>): string {
  const times = new Map<string, number>()
  for (const { trade } of [...lines, ...orders]) {
    if (trade) {
      times.set(trade, (times.get(trade) ?? 0) + 1)
    }
  }
  return [...times].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

export function vendorExpense(parts: Pick<ExpenseInput, 'spentOn' | 'payee' | 'trade' | 'amount' | 'note'>): ExpenseInput {
  return { ...parts, paid: false, paidOn: '', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '' }
}

export function maybeSameLine(lines: VendorLine[], amount: number | null): VendorLine | undefined {
  return amount === null ? undefined : lines.find((line) => line.amount === amount && !line.ticked)
}

export function maybeRecorded(lines: VendorLine[], order: VendorOrder): VendorLine | undefined {
  return lines.find((line) => line.caseId === order.caseId && !line.fromOrder && line.spentOn >= order.orderedOn)
}

const plain = (name: string) => name.replace(/\s+|股份有限公司|有限公司|企業社|公司|行$/g, '')

export function sameVendor(vendors: VendorSummary[], dismissed: ReadonlySet<string>): [VendorSummary, VendorSummary] | null {
  for (const [index, one] of vendors.entries()) {
    const other = vendors.slice(index + 1).find((candidate) => {
      const [a, b] = [plain(one.name), plain(candidate.name)]
      return Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)) && !dismissed.has(pairKey(one, candidate))
    })
    if (other) {
      return [one, other]
    }
  }
  return null
}

export function pairKey(one: Pick<VendorSummary, 'name'>, other: Pick<VendorSummary, 'name'>): string {
  return [one.name, other.name].sort().join('\n')
}

export function wholeGroupMatching(statement: VendorStatement): VendorLine[] {
  const { total } = statement
  if (total === null || total === 0 || checkMath(statement).gap === 0) {
    return []
  }
  const { now, earlier } = groupLines(statement)
  return [now, [...now, ...earlier]].find((lines) => lines.reduce((sum, { amount }) => sum + amount, 0) === total) ?? []
}

export function withTicks(statement: VendorStatement, ids: number[]): VendorStatement {
  return { ...statement, lines: statement.lines.map((line) => (line.paidOn ? { ...line, ticked: false } : { ...line, ticked: ids.includes(line.expenseId), vendorAmount: null })) }
}
