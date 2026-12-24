import { describe, expect, it } from 'vitest'
import { siteOverlapText } from './siteOverlap.ts'

const calendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }
const visit = (id: number, trade: string, startsOn: string, endsOn: string, patch = {}) => ({ id, trade, startsOn, endsOn, doneAt: null, sundayWork: false, ...patch })

describe('siteOverlapText', () => {
  it('names each trade there on the same working days, and those days', () => {
    const visits = [visit(1, '泥作', '2026-12-23', '2026-12-24'), visit(2, '木作', '2026-12-24', '2026-12-28'), visit(3, '油漆', '2026-12-28', '2026-12-30')]
    expect(siteOverlapText(visits, { id: 1, startsOn: '2026-12-24', endsOn: '2026-12-28' }, calendar)).toBe('木作 12/24、12/26、12/28；油漆 12/28')
  })

  it('leaves out finished trades and days only one of them works', () => {
    const visits = [visit(2, '木作', '2026-12-24', '2026-12-24', { doneAt: '2026-12-24T02:00:00Z' }), visit(3, '油漆', '2026-12-27', '2026-12-27', { sundayWork: true })]
    expect(siteOverlapText(visits, { startsOn: '2026-12-24', endsOn: '2026-12-28' }, calendar)).toBe('')
    expect(siteOverlapText(visits, { startsOn: '2026-12-24', endsOn: '', sundayWork: true }, calendar)).toBe('')
  })
})
