import { describe, expect, it } from 'vitest'
import {
  claimMonthDay,
  claimPayee,
  crewClaimable,
  crewClaimsSummary,
  crewClaimsBatchReply,
  claimStatusLabel,
  designerClaimStatus,
  parseClaimAmount,
  pendingClaimCount,
  statementClaimStatus,
} from './crewClaims.ts'
import { crewClaimReply } from './crewClaimReply.ts'

describe('crew claims', () => {
  it('accepts only positive whole NT$ amounts within the limit', () => {
    expect(parseClaimAmount('36,000')).toBe(36000)
    expect(parseClaimAmount(' 800 ')).toBe(800)
    expect(parseClaimAmount('0')).toBeNull()
    expect(parseClaimAmount('-5')).toBeNull()
    expect(parseClaimAmount('12.5')).toBeNull()
    expect(parseClaimAmount('100000000')).toBeNull()
    expect(parseClaimAmount('')).toBeNull()
  })

  it('shows a recorded claim as paid once its expense is paid', () => {
    expect(designerClaimStatus({ status: 'recorded', expensePaid: true })).toBe('paid')
    expect(designerClaimStatus({ status: 'recorded', expensePaid: false })).toBe('recorded')
    expect(designerClaimStatus({ status: 'returned', expensePaid: false })).toBe('returned')
    expect(claimStatusLabel('pending')).toBe('待核對')
    expect(claimStatusLabel('paid')).toBe('已付款')
  })

  it('counts pending claims and prefers the scheduled crew name as payee', () => {
    expect(pendingClaimCount([{ status: 'pending' }, { status: 'returned' }, { status: 'pending' }])).toBe(2)
    expect(claimPayee({ crewName: ' 阿明 ', claimant: '明哥' })).toBe('阿明')
    expect(claimPayee({ crewName: '', claimant: '明哥' })).toBe('明哥')
  })

  it('writes the LINE note for recorded and returned claims', () => {
    const claim = { crewName: '阿明', claimant: '阿明', amount: 36000, returnReason: '' }
    expect(crewClaimReply({ ...claim, status: 'recorded' })).toBe('阿明師傅您好，您請款的 NT$ 36,000 我核對好也記帳了，付款後連結會顯示「已付款」。連結：')
    expect(crewClaimReply({ ...claim, status: 'recorded', expensePaid: true })).toBe('阿明師傅您好，您請款的 NT$ 36,000 我核對好也付款了，連結會顯示「已付款」。連結：')
    expect(crewClaimReply({ ...claim, status: 'recorded', expenseAmount: 36000 })).toContain('我核對好也記帳了')
    expect(crewClaimReply({ ...claim, status: 'recorded', expenseAmount: 34000 })).toBe('阿明師傅您好，您請款的 NT$ 36,000，我核對後記 NT$ 34,000，付款後連結會顯示「已付款」。連結：')
    expect(crewClaimReply({ ...claim, status: 'recorded', expenseAmount: 34000, expensePaid: true })).toBe('阿明師傅您好，您請款的 NT$ 36,000，我核對後記 NT$ 34,000，也付款了。連結：')
    expect(crewClaimReply({ ...claim, status: 'recorded', expenseAmount: 34000, adjustReason: '材料費另外算' })).toContain('我核對後記 NT$ 34,000（材料費另外算），')
    expect(crewClaimReply({ ...claim, status: 'recorded', expenseAmount: 37000, adjustReason: '材料費另外算' })).not.toContain('材料費')
    expect(crewClaimReply({ ...claim, status: 'returned', returnReason: '材料已含在第一期' })).toBe(
      '阿明師傅您好，您請款的 NT$ 36,000 先退回：材料已含在第一期。麻煩在連結按「修改後重送」，謝謝！連結：',
    )
  })

  it('shortens a claim date to month/day', () => {
    expect(claimMonthDay('2026-12-10')).toBe('12/10')
    expect(claimMonthDay('2027-01-05')).toBe('1/5')
  })

  it('labels a resubmitted returned claim on the statement', () => {
    expect(statementClaimStatus({ status: 'returned', resubmitted: true })).toEqual({ label: '已重送', badge: 'sent' })
    expect(statementClaimStatus({ status: 'returned', resubmitted: false })).toEqual({ label: '退回', badge: 'rejected' })
    expect(statementClaimStatus({ status: 'pending', resubmitted: false })).toEqual({ label: '待核對', badge: 'open' })
  })

  it('writes one LINE note for claims recorded together', () => {
    const claims = [
      { caseName: '林宅', trade: '水電', amount: 36000, description: '配管第一期' },
      { caseName: '王宅', trade: '', amount: 5000, description: '追加插座' },
    ]
    expect(crewClaimsBatchReply('阿明', claims, null, true)).toBe(
      '阿明師傅您好，您請款的 2 筆我核對好也記帳了：\n・林宅 水電 NT$ 36,000 配管第一期\n・王宅 NT$ 5,000 追加插座\n合計 NT$ 41,000，付款後對帳單會顯示「已付」。對帳單：',
    )
    expect(crewClaimsBatchReply('阿明', claims, null, false, '2026-12-20')).toBe(
      '阿明師傅您好，您請款的 2 筆我核對好也記帳了，預計 12/20 匯款：\n・林宅 水電 NT$ 36,000 配管第一期\n・王宅 NT$ 5,000 追加插座\n合計 NT$ 41,000，付款後對帳單會顯示「已付」。謝謝！',
    )
    expect(crewClaimsBatchReply('阿明', claims, { paidOn: '2026-12-15' }, false)).toBe(
      '阿明師傅您好，您請款的 2 筆我核對好也付款了（12/15 匯出）：\n・林宅 水電 NT$ 36,000 配管第一期\n・王宅 NT$ 5,000 追加插座\n合計 NT$ 41,000，對帳單會顯示「已付」。謝謝！',
    )
  })

  it('shows what is still claimable in the collapsed header next to the claim states', () => {
    const days = [{ workOn: '2026-12-19', workers: 2, note: '' }]
    expect(crewClaimable({ labor: { dayRate: 2800, claimed: 0, days } })).toBe(5600)
    expect(crewClaimable({ labor: { dayRate: 2800, claimed: 9000, days } })).toBe(0)
    expect(crewClaimable({ pay: { agreed: 65000, claimed: 30000 } })).toBe(35000)
    expect(crewClaimable({})).toBe(0)
    expect(crewClaimsSummary([], 14000).text).toBe('還可請 NT$ 14,000')
    expect(crewClaimsSummary([{ status: 'pending', resubmitted: false }], 5600).text).toBe('還可請 NT$ 5,600・1 筆待核對')
    expect(crewClaimsSummary([{ status: 'recorded', resubmitted: false }, { status: 'paid', resubmitted: false }], 0, 25000).text).toBe('等付款 NT$ 25,000・已付款 1 筆')
    expect(crewClaimsSummary([{ status: 'paid', resubmitted: false }], 0).text).toBe('已付款 1 筆')
  })
})
