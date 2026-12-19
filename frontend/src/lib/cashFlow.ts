import type { CashFlowItem, CashFlowKind, CashFlowWeek } from '../api/types.ts'
import { parseMoney } from './format.ts'

export type CashFlowMode = 'all' | 'confirmed'

export type WeekBalance = {
  week: CashFlowWeek
  moneyIn: number
  moneyOut: number
  net: number
  balance: number
  items: CashFlowItem[]
}

export function weekBalances(weeks: CashFlowWeek[], openingBalance: number, mode: CashFlowMode): WeekBalance[] {
  let balance = openingBalance
  return weeks.map((week) => {
    const withEstimates = mode === 'all'
    const moneyIn = week.confirmedIn + (withEstimates ? week.estimatedIn : 0)
    const moneyOut = week.confirmedOut + (withEstimates ? week.estimatedOut : 0)
    const net = moneyIn - moneyOut
    balance += net
    const items = withEstimates ? week.items : week.items.filter((item) => !item.estimated)
    return { week, moneyIn, moneyOut, net, balance, items }
  })
}

export function firstShortfall(rows: WeekBalance[]): WeekBalance | null {
  return rows.find((row) => row.balance < 0) ?? null
}

export function lowestBalance(rows: WeekBalance[]): number {
  return rows.reduce((lowest, row) => Math.min(lowest, row.balance), Number.POSITIVE_INFINITY)
}

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function weekLabel(week: Pick<CashFlowWeek, 'start' | 'end'>): string {
  return `${monthDay(week.start)}–${monthDay(week.end)}`
}

export function itemDay(item: Pick<CashFlowItem, 'on'>): string {
  return monthDay(item.on)
}

const kindLabels: Record<CashFlowKind, string> = {
  receivable: '已請款',
  retention: '保留款到期',
  milestone: '依工期推算',
  billing_ready: '已達請款條件',
  payable: '還沒付',
  crew: '依報價成本推算',
  deposit: '押金預計退還',
  client_refund: '溢收還沒退給業主',
}

const paymentDueDays = 7

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function itemNote(item: CashFlowItem): string {
  if (item.overdue && item.kind === 'deposit') {
    return `押金逾期未退（原預計 ${monthDay(item.originalOn)} 退）`
  }
  if (item.overdue && item.kind === 'payable') {
    return `原預計 ${monthDay(item.originalOn)} 付，還沒付`
  }
  if (item.kind === 'payable' && item.expectedPay) {
    return '預計付款日'
  }
  if (item.overdue) {
    return `逾期（原應 ${monthDay(item.originalOn)} 收）`
  }
  if (item.kind === 'payable' && item.originalOn < item.on) {
    return `${monthDay(item.originalOn)} 的支出還沒付`
  }
  if (item.kind === 'milestone' && addDays(item.originalOn, paymentDueDays) < item.on) {
    return `預計 ${monthDay(item.originalOn)} 該請款，今天請款約一週後收`
  }
  if (item.kind === 'milestone') {
    return `預計 ${monthDay(item.originalOn)} 請款，約一週後收`
  }
  if (item.kind === 'billing_ready') {
    return `${monthDay(item.originalOn)} 已達請款條件，今天請款約一週後收`
  }
  if (item.kind === 'crew') {
    return `${monthDay(item.originalOn)} 完工後付`
  }
  return kindLabels[item.kind]
}

export function itemLink(item: Pick<CashFlowItem, 'caseId' | 'kind'>): string {
  if (item.kind === 'client_refund') {
    return `/cases/${item.caseId}/settlement`
  }
  const tabs: Partial<Record<CashFlowKind, string>> = { payable: 'expenses', crew: 'schedule', deposit: 'deposits' }
  const tab = tabs[item.kind] ?? 'payments'
  return `/cases/${item.caseId}?tab=${tab}`
}

export const openingBalanceKey = 'cashFlowOpeningBalance'

export function loadOpeningBalance(): string {
  try {
    return localStorage.getItem(openingBalanceKey) ?? ''
  } catch {
    return ''
  }
}

export function saveOpeningBalance(text: string): void {
  try {
    if (text.trim() === '') {
      localStorage.removeItem(openingBalanceKey)
    } else {
      localStorage.setItem(openingBalanceKey, text.trim())
    }
  } catch {
    return
  }
}

export function openingBalanceOf(text: string): number | null {
  return text.trim() === '' ? 0 : parseMoney(text)
}
