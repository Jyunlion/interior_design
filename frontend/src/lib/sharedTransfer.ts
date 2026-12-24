import type { TransferReport } from '../api/types.ts'
import { revealField } from './reveal.ts'

export function sharesTransfer(report: TransferReport): boolean {
  return report.batchId !== undefined && (report.batchTotal ?? 0) > report.amount
}

export function transferBatchAnchor(batchId: number | undefined): string {
  return `transfer-batch-${batchId}`
}

export function revealTransferBatch({ batchId }: TransferReport) {
  revealField(document.getElementById(transferBatchAnchor(batchId)))
}
