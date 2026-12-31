import type { BillingReadyMilestone, PaymentMilestone, Receivable, ReceivablesOverview, Studio } from '../api/types.ts'
import { formatMoney, formatNearDate } from './format.ts'
import { billingByCase, combinedReminderMessage, overdueNudgeMessage, paymentMessage } from './payments.ts'
import { messageWithLink } from './share.ts'
import { daysBetween } from './todos.ts'
import { billingDuePath } from './casePlaces.ts'
import { paymentShortfall } from './paymentText.ts'

export type BillableInstallment = Pick<BillingReadyMilestone, 'milestoneId' | 'caseId' | 'caseName' | 'name' | 'amount'> & { clientName: string }

type CaseMoney = { caseId: number; caseName: string; amount: number; to: string }

export type UnaskedRow = (CaseMoney & { kind: 'billable'; items: BillableInstallment[] }) | (CaseMoney & { kind: 'advance'; count: number })

export type OwedGroup = { anchor: string; title: string; late: boolean; items: Receivable[] }

export function sumOf(items: { amount: number }[]): number {
  return items.reduce((sum, { amount }) => sum + amount, 0)
}

export function reportedAmount(receivable: Pick<Receivable, 'amount' | 'reportedAmount'>): number {
  return receivable.reportedAmount || receivable.amount
}

export function unreportedDue(receivables: Receivable[], caseId: number): number {
  return receivables.filter((r) => r.caseId === caseId).reduce((sum, r) => sum + (r.transferReported ? Math.max(r.amount - reportedAmount(r), 0) : r.amount), 0)
}

function byDeadline(a: Receivable, b: Receivable): number {
  return a.dueOn.localeCompare(b.dueOn) || a.requestedAt.localeCompare(b.requestedAt)
}

export function owedGroups(receivables: Receivable[]): OwedGroup[] {
  const late = [...receivables].filter(isLate).sort((a, b) => (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0))
  const waiting = receivables.filter((r) => !isLate(r)).sort(byDeadline)
  return [
    { anchor: 'overdue', title: '逾期', late: true, items: late },
    { anchor: 'waiting', title: '還沒到期', late: false, items: waiting },
  ].filter(({ items }) => items.length > 0)
}

export function isLate({ daysOverdue = 0 }: Pick<Receivable, 'daysOverdue'>): boolean {
  return daysOverdue > 0
}

export function howLongText(receivable: Receivable, today: string): string {
  if (isLate(receivable)) {
    return `逾期 ${receivable.daysOverdue} 天`
  }
  const left = daysBetween(today, receivable.dueOn)
  return left <= 0 ? '今天到期' : `剩 ${left} 天`
}

export function lastContactLines(receivable: Receivable): string[] {
  const { transferReported, lastOpenedAt, lastRemindedAt, remindCount = 0 } = receivable
  return [
    transferReported ? `業主說已匯 ${formatMoney(reportedAmount(receivable))}` : '',
    lastOpenedAt ? `業主 ${formatNearDate(lastOpenedAt)} 看過` : '業主還沒打開連結',
    lastRemindedAt ? `${formatNearDate(lastRemindedAt)} 催過${remindCount > 1 ? ` ${remindCount} 次` : ''}` : isLate(receivable) && !transferReported ? '還沒催過' : '',
  ].filter(Boolean)
}

export function partPaidText({ paidAmount = 0 }: Pick<Receivable, 'paidAmount'>): string {
  return paidAmount > 0 ? `已收 ${formatMoney(paidAmount)}` : ''
}

export function remindersByRow(rows: Receivable[]): Map<number, Receivable[]> {
  return new Map(billingByCase(rows.filter(({ transferReported }) => !transferReported)).map(({ items }) => [items[0].milestoneId, items]))
}

export function caseReminder(items: Receivable[], studio: Studio | null, dueTogether: number, today: string): string {
  const [first] = items
  if (items.length === 1) {
    return receivableReminder(first, studio, dueTogether)
  }
  const lines = items.map(({ name, amount, paidAmount = 0, dueOn, status, requestedAt, shareToken = '' }) => ({ name, amount: amount + paidAmount, paidAmount, dueOn, status, requestedAt, shareToken }))
  return combinedReminderMessage({ name: first.caseName, clientName: first.clientName ?? '' }, lines, dueTogether, today)
}

export function receivableReminder(receivable: Receivable, studio: Studio | null, dueTogether: number): string {
  if (isLate(receivable)) {
    return overdueNudgeMessage(receivable, studio, dueTogether)
  }
  const { caseName, clientName = '', name, amount, paidAmount = 0, dueOn, status, requestedAt, shareToken = '' } = receivable
  const text = paymentMessage({ name: caseName, clientName }, { name, amount: amount + paidAmount, paidAmount, dueOn, status, requestedAt }, dueTogether)
  return messageWithLink(text, shareToken)
}

export function afterPayment(overview: ReceivablesOverview, paid: Pick<PaymentMilestone, 'id' | 'amount' | 'paidAmount' | 'status'>): ReceivablesOverview {
  const left = paymentShortfall(paid)
  const receivables = overview.receivables.flatMap((r) => (r.milestoneId !== paid.id ? [r] : left > 0 ? [{ ...r, amount: left, paidAmount: paid.paidAmount, transferReported: false }] : []))
  return { ...overview, receivables, outstanding: sumOf(receivables), overdue: sumOf(receivables.filter(isLate)) }
}

type Unasked = Pick<ReceivablesOverview, 'billingReady' | 'retentionDue' | 'unbilledAdvances'>

export function unaskedRows({ billingReady = [], retentionDue, unbilledAdvances = [] }: Unasked): UnaskedRow[] {
  const installments: BillableInstallment[] = [...billingReady, ...retentionDue.map((r) => ({ ...r, clientName: r.clientName ?? '' }))]
  const billable = billingByCase(installments).map(({ caseId, items }) => ({ kind: 'billable' as const, caseId, caseName: items[0].caseName, amount: sumOf(items), to: billingDuePath(caseId), items }))
  const advances = unbilledAdvances.map(({ caseId, caseName, amount, count }) => ({ kind: 'advance' as const, caseId, caseName, amount, count, to: `/cases/${caseId}?tab=payments` }))
  return [...billable, ...advances]
}
