import type { Payable, Payout, PayoutBoard, PayoutExpense, PayoutPayee, PayNotice, PendingCrewClaim } from '../api/types.ts'
import { monthDay, formatDay } from './dateText.ts'
import { isPayableDue, paymentNotice } from './expenses.ts'
import { daysBetween } from './todos.ts'

export type PayoutStep = 'choose' | 'transfer' | 'tell'

export type PayWhen = 'now' | 'week' | 'later'

export function sumOfItems(items: Pick<Payable, 'amount'>[]): number {
  return items.reduce((sum, { amount }) => sum + amount, 0)
}

function firstDue(items: Payable[]): string {
  return items.map(({ dueOn }) => dueOn ?? '').filter(Boolean).sort()[0] ?? ''
}

export function payWhen(items: Payable[], { today, weekEnd }: Pick<PayoutBoard, 'today' | 'weekEnd'>): PayWhen {
  const dueBy = (day: string) => items.some((item) => isPayableDue(item, day))
  return dueBy(today) ? 'now' : dueBy(weekEnd) ? 'week' : 'later'
}

export function usualItems({ items }: PayoutPayee, board: Pick<PayoutBoard, 'today' | 'weekEnd'>): Payable[] {
  const when = payWhen(items, board)
  return when === 'later' ? items : items.filter((item) => isPayableDue(item, when === 'now' ? board.today : board.weekEnd))
}

export function payeesWhen(board: PayoutBoard, when: PayWhen): PayoutPayee[] {
  return board.payees
    .filter(({ items }) => payWhen(items, board) === when)
    .sort((a, b) => (firstDue(a.items) || '9').localeCompare(firstDue(b.items) || '9') || sumOfItems(b.items) - sumOfItems(a.items))
}

export function firstChoice(board: PayoutBoard): Set<number> {
  const waiting = waitingPayouts(board)
  const items = waiting.length > 0 ? waiting.flatMap((payout) => payout.items) : payeesWhen(board, 'now').flatMap((payee) => usualItems(payee, board))
  return new Set(items.map(({ expenseId }) => expenseId))
}

export type Chosen = { people: number; total: number; notDue: number; expenses: PayoutExpense[] }

export function chosenOf(board: PayoutBoard, picked: ReadonlySet<number>): Chosen {
  const inOrder = (['now', 'week', 'later'] as const).flatMap((when) => payeesWhen(board, when))
  const perPerson = inOrder.map(({ items }) => items.filter(({ expenseId }) => picked.has(expenseId))).filter((items) => items.length > 0)
  const items = perPerson.flat()
  return { people: perPerson.length, total: sumOfItems(items), notDue: sumOfItems(items.filter((item) => !isPayableDue(item, board.today))), expenses: items.map(({ expenseId, amount }) => ({ id: expenseId, amount })) }
}

export function dueText(dueOn: string | undefined, today: string): string {
  if (!dueOn) {
    return '沒寫付款日'
  }
  const late = daysBetween(dueOn, today)
  return late > 0 ? `已過 ${late} 天` : late === 0 ? '今天到期' : `${formatDay(dueOn)}到期`
}

export function payeeDueText(items: Payable[], today: string): string {
  return dueText(firstDue(items), today)
}

type OfCase = { caseId: number; caseName: string; caseArchived?: boolean }

export function caseLabel({ caseName, caseArchived }: Omit<OfCase, 'caseId'>): string {
  return caseArchived ? `${caseName}（已封存）` : caseName
}

export function casesText(items: OfCase[]): string {
  const cases = [...new Map(items.map((item) => [item.caseId, item])).values()]
  const archived = cases.filter(({ caseArchived }) => caseArchived).length
  return cases.length === 1 ? caseLabel(cases[0]) : `${cases.length} 案${archived > 0 ? `（${archived} 案已封存）` : ''}`
}

export function claimsByPerson(claims: PendingCrewClaim[]): PendingCrewClaim[][] {
  const people = new Map<string, PendingCrewClaim[]>()
  claims.forEach((claim) => people.set(claim.person, [...(people.get(claim.person) ?? []), claim]))
  return [...people.values()]
}

export function whatFor(items: Payable[]): string {
  const trades = [...new Set(items.map(({ trade }) => trade).filter(Boolean))]
  const what = trades.length === 1 ? trades[0] : ''
  return [casesText(items), what, items.length > 1 ? `${items.length} 筆` : ''].filter(Boolean).join('・')
}

export function itemText(item: Payable): string {
  return [caseLabel(item), item.trade, item.note.trim()].filter(Boolean).join('・')
}

export function waitingPayouts({ payouts }: PayoutBoard): Payout[] {
  return payouts.filter(({ paidAt }) => paidAt === null)
}

export function paidPayouts({ payouts }: PayoutBoard): Payout[] {
  return payouts.filter(({ paidAt }) => paidAt !== null)
}

export function stepOf(board: PayoutBoard, wanted: PayoutStep | null = null): PayoutStep {
  if (board.payouts.length === 0 || wanted === 'choose') {
    return 'choose'
  }
  const allPaid = waitingPayouts(board).length === 0
  return allPaid || (wanted === 'tell' && paidPayouts(board).length > 0) ? 'tell' : 'transfer'
}

export function nextWaiting(board: PayoutBoard, currentId: number | null, skipped: readonly number[]): Payout | undefined {
  const waiting = waitingPayouts(board)
  return waiting.find(({ id }) => id === currentId) ?? waiting.find(({ id }) => !skipped.includes(id)) ?? waiting.toSorted((a, b) => skipped.indexOf(a.id) - skipped.indexOf(b.id))[0]
}

export function paidNotice({ name, paidOn, total, items, byCash }: PayNotice): string {
  return paymentNotice({ payee: name, paidOn, total, items, byCash })
}

export function paidText({ paidOn, byCash }: Pick<PayNotice, 'paidOn' | 'byCash'>): string {
  return `${monthDay(paidOn)} ${byCash ? '付現金' : '轉好了'}`
}
