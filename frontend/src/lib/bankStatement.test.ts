import { describe, expect, it } from 'vitest'
import type { BankMatchCandidate, BankMatchLine } from '../api/types.ts'
import { candidateSource, candidateTitle, decodeStatementFile, depositBatch, depositPayment, lineChoices } from './bankStatement.ts'

const report: BankMatchCandidate = {
  kind: 'report',
  id: 7,
  milestoneId: 3,
  caseId: 1,
  caseName: '王宅',
  clientName: '王小姐',
  name: '第 1 期',
  amount: 30000,
  accountLast5: '12345',
  reportedBy: '王小姐',
}
const milestone: BankMatchCandidate = { ...report, kind: 'milestone', id: 4, clientName: '', accountLast5: '', reportedBy: '' }
const line: BankMatchLine = { line: 2, date: '2026-12-10', amount: 30000, tail: '', text: '', confidence: 'amount', suggestion: report, nameMatch: false, alternatives: [milestone], recorded: null }

describe('bank statement helpers', () => {
  it('decodes UTF-8 and falls back to Big5 bank exports', () => {
    expect(decodeStatementFile(new TextEncoder().encode('存入 1,000').buffer)).toBe('存入 1,000')
    const big5 = new Uint8Array([0xa6, 0x73, 0xa4, 0x4a, 0x20, 0x31])
    expect(decodeStatementFile(big5.buffer)).toBe('存入 1')
  })

  it('describes where a candidate comes from', () => {
    expect(candidateTitle(report)).toBe('王宅・王小姐 第 1 期')
    expect(candidateTitle(milestone)).toBe('王宅 第 1 期')
    expect(candidateSource(report)).toBe('王小姐回報匯款，末五碼 12345')
    expect(candidateSource(milestone)).toBe('已請款未收')
  })

  it('records the deposit date and amount, keeping the reported tail when the bank shows none', () => {
    expect(depositPayment(line, report)).toEqual({ paidAmount: 30000, paidOn: '2026-12-10', receiptNo: '', method: 'transfer', accountLast5: '12345' })
    expect(depositPayment({ ...line, tail: '54321' }, report).accountLast5).toBe('54321')
    expect(lineChoices(line)).toEqual([report, milestone])
    expect(lineChoices({ ...line, suggestion: null, alternatives: [] })).toEqual([])
  })

  it('records a transfer for several bills with what the bank shows', () => {
    const batch = { ...report, kind: 'batch' as const, id: 7 }
    expect(depositBatch(line, batch)).toEqual({ amount: 30000, paidOn: '2026-12-10', accountLast5: '12345', parts: [] })
  })
})
