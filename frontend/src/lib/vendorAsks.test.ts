import { describe, expect, it } from 'vitest'
import { askedText, waitsForVendor } from './vendorAsks.ts'

const today = '2026-12-25'

describe('asking vendors', () => {
  it.each([
    ['today', { askedOn: '2026-12-25', crewStartsOn: '2026-12-25' }, '12/25 問過', true],
    ['two days ago', { askedOn: '2026-12-23', crewStartsOn: '2027-01-06' }, '12/23 問過', true],
    ['three days ago', { askedOn: '2026-12-22', crewStartsOn: '2027-01-06' }, '12/22 問過，3 天沒回', false],
    ['yesterday, with the crew coming tomorrow', { askedOn: '2026-12-24', crewStartsOn: '2026-12-26' }, '12/24 問過，1 天沒回', false],
    ['never', { askedOn: '', crewStartsOn: '2026-12-26' }, '', false],
  ])('%s', (_when, order, text, waits) => {
    expect(askedText({ ...order, arrivedOn: '' }, today)).toBe(text)
    expect(waitsForVendor({ ...order, arrivedOn: '' }, today)).toBe(waits)
  })

  it('says nothing once the order has arrived', () => {
    expect(askedText({ askedOn: '2026-12-20', crewStartsOn: '', arrivedOn: '2026-12-24' }, today)).toBe('')
  })
})
