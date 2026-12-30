import type { Payments, TransferReport } from '../api/types.ts'
import { transferBatches, type TransferBatch } from './payments.ts'

export type ReportedTransfer = { key: string; milestoneId: number; report: TransferReport; amount: number; batch?: TransferBatch }

export function reportedTransfers(payments: Payments | null): ReportedTransfer[] {
  if (!payments) {
    return []
  }
  const open = [...payments.milestones, ...payments.designFees, ...payments.advances].filter(({ status }) => status !== 'paid')
  const batches = new Map(transferBatches(open).map((batch) => [batch.batchId, batch]))
  const found = new Map<string, ReportedTransfer>()
  for (const { id: milestoneId, transferReports = [] } of open) {
    for (const report of transferReports) {
      const batch = batches.get(report.batchId ?? 0)
      const key = batch ? `batch-${batch.batchId}` : `report-${report.id}`
      if (!found.has(key)) {
        found.set(key, { key, milestoneId, report, amount: batch?.total ?? report.amount, batch })
      }
    }
  }
  return [...found.values()]
}
