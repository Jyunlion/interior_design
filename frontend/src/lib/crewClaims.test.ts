import { describe, expect, it } from 'vitest'
import { claimMonthDay, claimPayee, crewClaimReply, claimStatusLabel, designerClaimStatus, parseClaimAmount, pendingClaimCount } from './crewClaims.ts'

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
    expect(crewClaimReply({ ...claim, status: 'returned', returnReason: '材料已含在第一期' })).toBe(
      '阿明師傅您好，您請款的 NT$ 36,000 先退回：材料已含在第一期。麻煩在連結按「修改後重送」，謝謝！連結：',
    )
  })

  it('shortens a claim date to month/day', () => {
    expect(claimMonthDay('2026-12-10')).toBe('12/10')
    expect(claimMonthDay('2027-01-05')).toBe('1/5')
  })
})
