import { describe, expect, it } from 'vitest'
import type { StudioCost } from '../api/types.ts'
import { commonCostsLeft, costDraft, costNames, costWhen, monthStory, newCostDraft, newOnceDraft, parseCostDraft, removalConsequence, type StudioCostDraft } from './studioCosts.ts'

const today = '2026-12-09'

const rent: StudioCost = {
  id: 1,
  name: '房租',
  amount: 35000,
  day: 5,
  everyMonths: 1,
  fromMonth: '2026-10',
  lastMonth: '',
  keepsPast: true,
  editFrom: '2027-01',
  months: [
    { month: '2026-12', on: '2026-12-05', name: '房租', amount: 35000, usualAmount: 35000 },
    { month: '2027-01', on: '2027-01-05', name: '房租', amount: 35000, usualAmount: 35000 },
  ],
}

const draft: StudioCostDraft = { name: ' 房租 ', amount: '3.5萬', day: '5', everyMonths: 1, fromMonth: '2026-12', lastMonth: '' }

const problemOf = (patch: Partial<StudioCostDraft>, earliest = '') => {
  const parsed = parseCostDraft({ ...draft, ...patch }, earliest)
  return 'error' in parsed ? parsed.field : ''
}

describe('studio cost form', () => {
  it('reads the usual ways of writing an amount', () => {
    expect(parseCostDraft(draft, '')).toEqual({ input: { name: '房租', amount: 35000, day: 5, everyMonths: 1, fromMonth: '2026-12', lastMonth: '' } })
  })

  it('names the field that is missing or wrong', () => {
    expect(problemOf({ name: ' ' })).toBe('name')
    expect(problemOf({ amount: '' })).toBe('amount')
    expect(problemOf({ amount: '0' })).toBe('amount')
    expect(problemOf({ day: '' })).toBe('day')
    expect(problemOf({ fromMonth: '' })).toBe('fromMonth')
    expect(problemOf({ fromMonth: '2026-11' }, '2026-12')).toBe('fromMonth')
    expect(problemOf({ fromMonth: '2026-11' })).toBe('')
    expect(problemOf({ lastMonth: '2026-11' })).toBe('lastMonth')
    expect(problemOf({ lastMonth: '2026-12' })).toBe('')
  })

  it('starts a change after the last payment and a purchase today', () => {
    expect(costDraft(rent)).toMatchObject({ amount: '35000', day: '5', fromMonth: '2027-01' })
    expect(newCostDraft(today)).toMatchObject({ day: '', everyMonths: 1, fromMonth: '2026-12' })
    expect(newOnceDraft(today)).toMatchObject({ day: '09', everyMonths: 0, fromMonth: '2026-12' })
    expect(costDraft({ ...rent, everyMonths: 0, editFrom: '2026-12' }).day).toBe('05')
  })
})

describe('studio cost words', () => {
  it('says when a cost is paid', () => {
    expect(costWhen(rent, today)).toBe('每月 5 日・下次 2027/1/5')
    expect(costWhen({ ...rent, fromMonth: '2027-01' }, today)).toBe('1 月起每月 5 日・下次 2027/1/5')
    expect(costWhen({ ...rent, everyMonths: 2, lastMonth: '2027-03' }, today)).toBe('每 2 個月，5 日・下次 2027/1/5・付到 2027 年 3 月')
    expect(costWhen({ ...rent, everyMonths: 12, months: [] }, today)).toBe('每年 10 月 5 日')
    expect(costWhen({ ...rent, lastMonth: '2026-11' }, today)).toBe('每月 5 日・付到 2026 年 11 月，已結束')
    expect(costWhen({ ...rent, everyMonths: 0 }, today)).toMatch(/12\/5$/)
  })

  it('says what one month did', () => {
    const [december, january] = rent.months
    expect(monthStory(december, today)).toBe('12/5')
    expect(monthStory({ ...december, amount: 0 }, today)).toBe('12/5 沒付')
    expect(monthStory({ ...january, amount: 0 }, today)).toBe('1/5 不付')
    expect(monthStory({ ...december, amount: 1 }, today)).toBe('12/5，這次金額不同')
  })

  it('says what stays after deleting', () => {
    expect(removalConsequence(rent)).toContain('已經扣過的月份照舊')
    expect(removalConsequence({ ...rent, keepsPast: false })).toContain('都不再算')
  })

  it('offers the common costs that are not listed yet and shortens a long day', () => {
    expect(commonCostsLeft([{ name: '工作室房租' }]).map(({ name }) => name)).not.toContain('房租')
    expect(costNames(['房租', '勞健保'])).toBe('房租、勞健保')
    expect(costNames(['房租', '勞健保', '記帳費'])).toBe('房租、勞健保等 3 筆')
  })
})
