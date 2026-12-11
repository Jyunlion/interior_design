import { describe, expect, it } from 'vitest'
import type { Settlement, SettlementRecord } from '../api/types.ts'
import { issueLabel, settlementMessage, settlementState } from './settlement.ts'

const settlement: Settlement = {
  quote: { version: 1, subtotal: 520000, discount: 20000, total: 500000 },
  changes: [],
  addedTotal: 0,
  deductedTotal: 0,
  contractTotal: 518000,
  payments: [],
  paidTotal: 480000,
  balance: 38000,
  retention: [],
  retentionHeld: 25000,
  dueNow: 13000,
  designFees: [],
  designFeeTotal: 0,
  designPaidTotal: 0,
  designBalance: 0,
}

function record(patch: Partial<SettlementRecord>): SettlementRecord {
  return {
    id: 1,
    caseId: 1,
    version: 2,
    settlement,
    issuedAt: '2026-12-01T00:00:00Z',
    confirmedAt: null,
    confirmedBy: '',
    signed: false,
    superseded: false,
    changed: false,
    shareToken: 't',
    ...patch,
  }
}

describe('settlement state', () => {
  it('asks for a new version only after a confirmed settlement changes', () => {
    expect(settlementState(null)).toBe('none')
    expect(settlementState(record({}))).toBe('waiting')
    expect(settlementState(record({ changed: true }))).toBe('outdated')
    expect(settlementState(record({ confirmedAt: '2026-12-02T00:00:00Z' }))).toBe('confirmed')
    expect(settlementState(record({ confirmedAt: '2026-12-02T00:00:00Z', changed: true }))).toBe('reconfirm')
    expect(issueLabel(record({ confirmedAt: '2026-12-02T00:00:00Z', changed: true }))).toBe('產生第 3 版結算單')
    expect(issueLabel(record({ changed: true }))).toBe('更新結算單')
    expect(issueLabel(null)).toBe('產生結算單連結')
  })

  it('writes the LINE message with the balance and retention', () => {
    const message = settlementMessage({ name: '信義區住宅', clientName: '王先生' }, settlement)
    expect(message).toContain('王先生您好')
    expect(message).toContain('工程總價 NT$ 518,000')
    expect(message).toContain('本次尾款 NT$ 13,000')
    expect(message).toContain('保留款 NT$ 25,000')
    expect(message).not.toContain('代墊款')
    expect(settlementMessage({ name: '信義區住宅', clientName: '' }, { ...settlement, advanceBalance: 6000 })).toContain('另有代墊款 NT$ 6,000 待收')
  })
})
