import { formatMoney } from './format.ts'
import type { BankMatchCandidate, BankMatchLine, DepositConfidence, PaymentInput, TransferBatchInput } from '../api/types.ts'

export const confidenceLabels: Record<DepositConfidence, string> = {
  amount_tail: '金額＋末五碼',
  amount: '只有金額',
  partial: '部分收款',
  none: '找不到',
  recorded: '已記錄',
  ambiguous: '同金額多筆',
}

export function decodeStatementFile(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('big5').decode(bytes)
  }
}

export function candidateKey(candidate: BankMatchCandidate): string {
  return `${candidate.kind}-${candidate.id}`
}

export function candidateTitle(candidate: Pick<BankMatchCandidate, 'caseName' | 'clientName' | 'name'>): string {
  const who = candidate.clientName ? `・${candidate.clientName}` : ''
  return `${candidate.caseName}${who} ${candidate.name}`
}

export function candidateSource(candidate: BankMatchCandidate): string {
  if (candidate.kind === 'milestone') {
    return '已請款未收'
  }
  const tail = candidate.accountLast5 ? `，末五碼 ${candidate.accountLast5}` : ''
  const who = candidate.reportedBy ? `${candidate.reportedBy}回報匯款` : '業主回報匯款'
  return `${who}${tail}`
}

export function depositPayment(line: BankMatchLine, candidate: BankMatchCandidate): PaymentInput {
  return {
    paidAmount: line.amount,
    paidOn: line.date,
    receiptNo: '',
    method: 'transfer',
    accountLast5: line.tail || candidate.accountLast5,
  }
}

export function depositBatch(line: BankMatchLine, candidate: BankMatchCandidate): TransferBatchInput {
  return { amount: line.amount, paidOn: line.date, accountLast5: line.tail || candidate.accountLast5, parts: [] }
}

export function lineChoices(line: BankMatchLine): BankMatchCandidate[] {
  return line.suggestion ? [line.suggestion, ...line.alternatives] : line.alternatives
}

export function partialNote(line: BankMatchLine, candidate: BankMatchCandidate): string {
  return `記 ${formatMoney(line.amount)}，尚欠 ${formatMoney(candidate.amount - line.amount)}`
}
