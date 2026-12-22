import { describe, expect, it } from 'vitest'
import { changeOrderBillingText } from './changeOrderBilling.ts'

describe('changeOrderBillingText', () => {
  it('names the period an addition will join before and after approval', () => {
    const billing = { merged: false, periods: [{ number: 2, name: '木作進場' }] }
    expect(changeOrderBillingText(52000, 'sent', billing)).toBe('同意後這筆追加會併入工程款第 2 期（木作進場）請款')
    expect(changeOrderBillingText(52000, 'approved', { ...billing, merged: true })).toBe('這筆追加已併入工程款第 2 期（木作進場）請款')
  })

  it('names the periods a deduction comes off, or the settlement when all are billed', () => {
    const billing = { merged: false, periods: [{ number: 3, name: '完工驗收' }, { number: 2, name: '第 2 期' }] }
    expect(changeOrderBillingText(-45000, 'sent', billing)).toBe('同意後這筆減少會從工程款第 3 期（完工驗收）、第 2 期扣除')
    expect(changeOrderBillingText(-45000, 'sent', { merged: false, periods: [] })).toBe('各期都已請款，同意後這筆減少會在結算時扣除')
    expect(changeOrderBillingText(-45000, 'approved', { ...billing, merged: true })).toBe('這筆減少已從工程款第 3 期（完工驗收）、第 2 期扣除')
  })

  it('states how much the client has overpaid when a deduction exceeds what is still unpaid', () => {
    expect(changeOrderBillingText(-120000, 'sent', { merged: false, periods: [], overpaid: 109998 })).toBe('您已多付 NT$ 109,998，同意後設計師會與您確認退款')
    expect(changeOrderBillingText(-120000, 'draft', { merged: false, periods: [{ number: 3, name: '完工驗收' }], overpaid: 50000 })).toBe(
      '同意後這筆減少會從工程款第 3 期（完工驗收）扣除，扣完仍多付 NT$ 50,000，設計師會與您確認退款',
    )
    expect(changeOrderBillingText(-120000, 'sent', { merged: false, periods: [], overpaid: 0 })).toBe('各期都已請款，同意後這筆減少會在結算時扣除')
  })

  it('mentions a new period when every period is already billed, and says nothing without milestones', () => {
    expect(changeOrderBillingText(3000, 'sent', { merged: false, newPeriod: true, periods: [{ number: 4, name: '追加 #4 加插座' }] })).toBe('同意後這筆追加會另外新增一期「追加 #4 加插座」請款')
    expect(changeOrderBillingText(3000, 'sent', undefined)).toBe('')
    expect(changeOrderBillingText(3000, 'rejected', { merged: false, periods: [{ number: 1, name: '簽約' }] })).toBe('')
  })
})
