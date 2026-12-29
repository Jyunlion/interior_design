import { describe, expect, it } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import { nextStepAfterSigning } from './caseNextStep.ts'

const later = { id: 1, name: '尾款', amount: 50000, status: 'pending' } as PaymentMilestone

const step = (milestones: PaymentMilestone[], accepted: boolean, scheduled = false) => nextStepAfterSigning({ caseId: 3, payments: { designFees: [], milestones }, confirmed: true, accepted, scheduled })

describe('nextStepAfterSigning', () => {
  it('still asks for the installments of an accepted case that has none, because nothing can be billed without them', () => {
    expect(step([], true)).toEqual({ label: '設定付款分期，才能請款', to: '/cases/3?tab=payments' })
  })

  it('asks for crews only while the work is not accepted', () => {
    expect(step([later], false)?.label).toBe('排工班')
    expect(step([later], true)).toBeNull()
    expect(step([later], false, true)).toBeNull()
  })
})
