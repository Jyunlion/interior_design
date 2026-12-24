import type { AdvanceDue, BillingReadyMilestone, Receivable, ReceivablesOverview, RetentionReceivable } from '../api/types.ts'
import { billingDuePath, installmentPath } from './billingTrigger.ts'
import { billingByCase, overduePayments } from './payments.ts'

export type BillableInstallment = Pick<BillingReadyMilestone, 'milestoneId' | 'caseId' | 'caseName' | 'name' | 'amount'> & { clientName: string }

type CaseMoney = { caseId: number; caseName: string; amount: number; to: string }

export type CollectRow =
  | (CaseMoney & { kind: 'overdue'; items: Receivable[] })
  | (CaseMoney & { kind: 'reported'; items: Receivable[] })
  | (CaseMoney & { kind: 'billable'; items: BillableInstallment[] })
  | (CaseMoney & { kind: 'advance'; count: number })

function sumOf(items: { amount: number }[]): number {
  return items.reduce((sum, { amount }) => sum + amount, 0)
}

function paymentsPath(caseId: number, items: { milestoneId: number }[]): string {
  return installmentPath(caseId, items[0].milestoneId)
}

export function reportedAmount(receivable: Pick<Receivable, 'amount' | 'reportedAmount'>): number {
  return receivable.reportedAmount || receivable.amount
}

function overdueRows(overdue: Receivable[]): CollectRow[] {
  return billingByCase(overdue).map(({ caseId, items }) => ({ kind: 'overdue', caseId, caseName: items[0].caseName, amount: sumOf(items), to: paymentsPath(caseId, items), items }))
}

function reportedRows(reported: Receivable[]): CollectRow[] {
  return billingByCase(reported).map(({ caseId, items }) => ({
    kind: 'reported',
    caseId,
    caseName: items[0].caseName,
    amount: items.reduce((sum, item) => sum + reportedAmount(item), 0),
    to: paymentsPath(caseId, items),
    items,
  }))
}

function billableRows(ready: BillingReadyMilestone[], retention: RetentionReceivable[]): CollectRow[] {
  const installments: BillableInstallment[] = [...ready, ...retention.map((r) => ({ ...r, clientName: r.clientName ?? '' }))]
  return billingByCase(installments).map(({ caseId, items }) => ({ kind: 'billable', caseId, caseName: items[0].caseName, amount: sumOf(items), to: billingDuePath(caseId), items }))
}

function advanceRows(advances: AdvanceDue[]): CollectRow[] {
  return advances.map(({ caseId, caseName, amount, count }) => ({ kind: 'advance', caseId, caseName, amount, count, to: `/cases/${caseId}?tab=payments` }))
}

export type MoneyToCollect = { rows: CollectRow[]; waiting: Receivable[] }

export function moneyToCollect({ receivables, billingReady = [], retentionDue, unbilledAdvances = [] }: Pick<ReceivablesOverview, 'receivables' | 'billingReady' | 'retentionDue' | 'unbilledAdvances'>): MoneyToCollect {
  const reported = receivables.filter((r) => r.transferReported)
  const overdue = overduePayments(receivables).filter((r) => !r.transferReported)
  return {
    rows: [...overdueRows(overdue), ...reportedRows(reported), ...billableRows(billingReady, retentionDue), ...advanceRows(unbilledAdvances)],
    waiting: receivables.filter((r) => !reported.includes(r) && !overdue.includes(r)),
  }
}

const calmRowsShown = 3

export function foldCollectRows(rows: CollectRow[]): { first: CollectRow[]; hidden: number } {
  const urgent = rows.filter(({ kind }) => kind === 'overdue' || kind === 'reported').length
  const shown = urgent + calmRowsShown
  return rows.length > shown + 1 ? { first: rows.slice(0, shown), hidden: rows.length - shown } : { first: rows, hidden: 0 }
}
