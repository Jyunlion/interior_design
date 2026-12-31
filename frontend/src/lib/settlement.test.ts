import { describe, expect, it } from 'vitest'
import type { Settlement, SettlementRecord } from '../api/types.ts'
import { afterRefunds, amountDue, issueLabel, refundedTotal, refundMessage, settlementConfirmHint, settlementMessage, settlementState } from './settlement.ts'
import { clientRefundsPath } from './casePlaces.ts'
import { netReceived, refundedNote, overpaymentLabel, refundHowText } from './refundText.ts'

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

  it('asks for what a refund left owed, in every wording', () => {
    const paidUp = { ...settlement, contractTotal: 100000, paidTotal: 100000, balance: 0, retentionHeld: 0, dueNow: 0 }
    const refunds = [{ amount: 10000 }]
    expect(amountDue(paidUp, refunds)).toEqual({ label: '退款後應付', amount: 10000 })
    expect(settlementMessage({ name: '信義區住宅', clientName: '王先生' }, paidUp, 0, refunds)).toContain('已收 NT$ 100,000，已退還 NT$ 10,000，本次尾款 NT$ 10,000')
    expect(settlementConfirmHint({ ...paidUp, balance: -5000, dueNow: -5000 }, refunds)).toContain('尾款依此支付')
    const overpaid = { ...paidUp, balance: -10000, dueNow: -10000 }
    expect(settlementMessage({ name: '信義區住宅', clientName: '王先生' }, overpaid, 0, refunds)).toContain('已退還 NT$ 10,000，溢收已全數退還')
    expect(settlementMessage({ name: '信義區住宅', clientName: '王先生' }, overpaid, 0, [{ amount: 4000 }])).toContain('溢收 NT$ 6,000')
  })

  it('keeps the retention held out of what a refund left owed', () => {
    const paidUp = { ...settlement, balance: 0, retentionHeld: 0, dueNow: 0, retention: [{ name: '保固金', amount: 25000, paidAmount: 0, paidOn: '', receiptNo: '', retentionMonths: 12 }] }
    expect(afterRefunds(paidUp, 10000)).toMatchObject({ balance: 10000, retentionHeld: 10000, dueNow: 0 })
    expect(amountDue(paidUp, [{ amount: 10000 }])).toEqual({ label: '退款後應付', amount: 0 })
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

describe('refund message', () => {
  it('tells the client the amount, date, method and what is left', () => {
    const partial = refundMessage({ name: '信義區住宅', clientName: '王先生' }, { refundedOn: '2026-12-19', amount: 4000, method: 'transfer' }, 6000, true)
    expect(partial).toContain('「信義區住宅」多收的工程款 NT$ 4,000 已於 12/19 以轉帳退還給您')
    expect(partial).toContain('其餘 NT$ 6,000 會再退還給您。')
    expect(partial).toMatch(/退款紀錄可在結算單查看：$/)
    const full = refundMessage({ name: '信義區住宅', clientName: '' }, { refundedOn: '2026-01-05', amount: 10000, method: 'other' }, 0, false)
    expect(full).toContain('已於 1/5 退還給您')
    expect(full).toMatch(/多收的款項已全部退還。$/)
  })

  it('adds refund amounts', () => {
    expect(refundedTotal([{ amount: 4000 }, { amount: 6000 }])).toBe(10000)
    expect(refundedTotal([])).toBe(0)
  })
})

describe('received net of refunds', () => {
  it('subtracts refunds from what the client paid, like the 收支 page', () => {
    expect(netReceived({ paidTotal: 2764998, refundedTotal: 109998 })).toBe(2655000)
    expect(netReceived({ paidTotal: 50000 })).toBe(50000)
    expect(refundedNote(109998)).toBe('已收已扣掉退給業主的 NT$ 109,998')
  })

  it('labels the overpayment owed and links to the refund card', () => {
    expect(overpaymentLabel(109998)).toBe('溢收 NT$ 109,998 待退')
    expect(clientRefundsPath(7)).toBe('/cases/7/settlement#client-refunds')
  })
})

describe('overpaid wording', () => {
  it('ends the confirm hint with how the overpayment is returned instead of paying 尾款', () => {
    expect(settlementConfirmHint(settlement, [])).toContain('尾款依此支付')
    expect(settlementConfirmHint({ ...settlement, balance: -109998, retentionHeld: 0, dueNow: -109998 }, [])).toBe('確認後代表您同意以上結算金額，設計師會與您確認退還方式；之後若有變動，設計師會另開新版結算單請您確認。')
    expect(settlementConfirmHint({ ...settlement, balance: -109998, retentionHeld: 0, dueNow: -109998 }, [{ amount: 50000 }])).toContain('溢收款依上方退款紀錄退還')
    expect(settlementConfirmHint({ ...settlement, balance: -109998, retentionHeld: 0, dueNow: -109998 }, [{ amount: 50000 }])).not.toContain('尾款')
  })

  it('names the account last five digits for transfers only', () => {
    expect(refundHowText({ method: 'transfer', accountLast5: '12345' })).toBe('轉帳退還至末五碼 12345')
    expect(refundHowText({ method: 'transfer' })).toBe('轉帳退還')
    expect(refundHowText({ method: 'cash', accountLast5: '12345' })).toBe('現金退還')
    expect(refundMessage({ name: '王宅', clientName: '王先生' }, { refundedOn: '2026-12-19', amount: 5000, method: 'transfer', accountLast5: '12345' }, 0, false)).toContain(
      '已於 12/19 以轉帳至您末五碼 12345 的帳戶退還給您',
    )
  })
})
