import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { dueChangedText, plannedDueText } from './paymentDue.ts'
import { deadlineText, lineState } from './moneyLineState.ts'
import { paymentMessage } from './payments.ts'

describe('payment due date texts', () => {
  it('shows the default due date and a chosen one before requesting', () => {
    expect(plannedDueText('', '2026-12-22')).toBe('付款期限 12/29（二），請款後 7 天')
    expect(plannedDueText('2027-01-05', '2026-12-22')).toBe('付款期限 1/5（二）')
  })

  it('tells the client the old and the new due date', () => {
    expect(dueChangedText({ dueOn: '2027-01-05', dueChangedFrom: '2026-12-29' })).toBe('設計師已把付款期限從 12/29（二）改成 1/5（二）')
    expect(dueChangedText({ dueOn: '2026-12-29' })).toBe('')
    const line = { name: '第 3 期', amount: 475833, status: 'requested' as const, dueOn: '2027-01-05', dueChangedFrom: '2026-12-29' }
    expect(deadlineText(line)).toBe('付款期限 1/5（原訂 12/29）')
    expect(lineState(line, '2026-12-23').detail).toBe('付款期限 1/5（原訂 12/29）')
  })

  it('writes the changed due date into the LINE message', () => {
    const milestone = { name: '第 3 期', label: '工程款（第 3 期）', amount: 475833, paidAmount: 0, status: 'requested', dueOn: '2027-01-05', dueChangedFrom: '2026-12-29' } as PaymentMilestone
    const caseData = { name: '王宅', clientName: '王小姐' }
    expect(paymentMessage(caseData, milestone)).toBe('王小姐您好，「王宅」工程款（第 3 期） NT$ 475,833 請款通知，付款期限改為 1/5（二），原訂 12/29（二），明細請看連結：')
    expect(paymentMessage(caseData, { ...milestone, dueChangedFrom: undefined })).toContain('請款通知，請於 1/5（二）前付款，明細請看連結：')
  })
})
