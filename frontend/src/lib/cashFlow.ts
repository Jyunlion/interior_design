import type { CashFlowItem, CashFlowKind, CashFlowWeek } from '../api/types.ts'
import { installmentPath } from './billingTrigger.ts'
import { crewClaimsAnchor } from './crewClaims.ts'
import { monthDay } from './dateText.ts'
import { formatNearDate, unbrokenMoney } from './format.ts'
import { materialOrdersAnchor } from './materialOrders.ts'
import { studioCostPath } from './studioCosts.ts'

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
  payable: '已記還沒付',
  crew_claim: '師傅請款待核對',
  crew_agreed: '談好的工錢',
  crew: '照報價成本估',
  material: '照報價成本估',
  deposit: '押金預計退還',
  client_refund: '溢收還沒退給業主',
  studio_cost: '工作室開銷',
  advance: '代墊款',
  archived_case: '封存案件',
}

function kindLabel({ kind }: CashFlowItem): string {
  return kindLabels[kind]
}

export function outgoingParts(items: CashFlowItem[], labelOf = kindLabel): string[] {
  return [false, true].flatMap((estimated) => {
    const totals = new Map<string, number>()
    for (const item of items.filter((i) => i.direction === 'out' && i.estimated === estimated)) {
      const label = labelOf(item) || kindLabel(item)
      totals.set(label, (totals.get(label) ?? 0) + item.amount)
    }
    const parts = [...totals].map(([label, amount]) => `${label} ${unbrokenMoney(amount)}`)
    return parts.length > 0 ? [`${estimated ? '估計要付' : '確定要付'}：${parts.join('、')}`] : []
  })
}

const paymentDueDays = 7

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function agreedPayNote({ on, originalOn, payAt, paymentNote }: CashFlowItem): string {
  const day = monthDay(originalOn)
  if (payAt === 'acceptance') {
    return originalOn < on ? `談好的工錢，${day} 驗收後該付，還沒付清` : `談好的工錢，預計 ${day} 驗收後付`
  }
  const terms = paymentNote ? `，發包單寫「${paymentNote}」，先全排在完工日` : ''
  if (originalOn < on) {
    return `談好的工錢，${day} ${payAt === 'entry' ? '進場' : '完工'}該付，還沒付清${terms}`
  }
  return `談好的工錢，${day} ${payAt === 'entry' ? '進場' : '完工後'}付${terms}`
}

const lateReceipts: Partial<Record<CashFlowKind, { what: string; action: string }>> = { retention: { what: '保留款', action: '收' }, deposit: { what: '押金', action: '退' } }

export function itemTitle({ caseName, label }: Pick<CashFlowItem, 'caseName' | 'label'>): string {
  return [caseName, label].filter(Boolean).join('・')
}

export function itemNote(item: CashFlowItem): string {
  const day = monthDay(item.originalOn)
  const late = item.originalOn < item.on
  if (item.longOverdueDays) {
    const { what, action } = lateReceipts[item.kind] ?? { what: '', action: '收' }
    return `${what}原應 ${formatNearDate(item.originalOn)} ${action}，過了 ${item.longOverdueDays} 天，先估兩週後收`
  }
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
  if (item.kind === 'crew_claim') {
    return late ? `師傅請款待核對，原本 ${day} 前該付` : `師傅請款待核對，預計 ${day} 付`
  }
  if (item.kind === 'crew_agreed') {
    return agreedPayNote(item)
  }
  if (item.kind === 'crew') {
    return `照報價成本估，${day} 完工後付`
  }
  if (item.kind === 'material') {
    return `照報價成本估，${day} 到貨後付`
  }
  return kindLabels[item.kind]
}

export function itemLink(item: Pick<CashFlowItem, 'caseId' | 'kind' | 'milestoneId' | 'studioCostId'>): string {
  if (item.studioCostId) {
    return studioCostPath(item.studioCostId)
  }
  if (item.milestoneId) {
    return installmentPath(item.caseId, item.milestoneId)
  }
  if (item.kind === 'client_refund') {
    return `/cases/${item.caseId}/settlement`
  }
  const tabs: Partial<Record<CashFlowKind, string>> = {
    payable: 'expenses',
    crew_claim: `expenses#${crewClaimsAnchor}`,
    crew_agreed: 'schedule',
    crew: 'schedule',
    material: `selections#${materialOrdersAnchor}`,
    deposit: 'deposits',
  }
  const tab = tabs[item.kind] ?? 'payments'
  return `/cases/${item.caseId}?tab=${tab}`
}
