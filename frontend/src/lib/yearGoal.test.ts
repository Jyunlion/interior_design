import { describe, expect, it } from 'vitest'
import type { YearCase, YearGoal } from '../api/types.ts'
import type { NextCase } from './nextCase.ts'
import { nextCaseProfit, unsureText, wanText, yearCaseLink, yearCaseNote, yearEffectText, yearPicture, yearStory } from './yearGoal.ts'

const found = (caseId: number, more: Partial<YearCase> = {}): YearCase => ({ caseId, caseName: `案子${caseId}`, completed: false, on: '2026-09-30', profit: 280000, atMost: false, ...more })

const year: YearGoal = {
  year: '2026',
  today: '2026-06-15',
  goal: 1_000_000,
  issuesInvoices: false,
  earned: 523_400,
  byYearEnd: 803_400,
  studioCostsPaid: 180_000,
  studioCostsAhead: 0,
  newCaseWeeks: 12,
  newCaseFinishOn: '2026-09-06',
  designFees: { received: 0, asked: 0, unasked: 0 },
  done: [found(1, { completed: true })],
  inHand: [found(2)],
  nextYear: [],
  unsure: [],
  usual: { profit: 120_000, cases: 5, finished: true },
}

const text = (change: Partial<YearGoal> = {}) => {
  const { clauses, notes } = yearStory({ ...year, ...change })
  return `${clauses.join('，')}。${notes.join('')}`.replaceAll('\u00a0', ' ')
}

describe('yearStory', () => {
  it('says what is earned, where the cases in hand lead, and how many more it takes', () => {
    expect(text()).toBe('今年已經留下 52 萬，手上的案子做完大概到 80 萬，離目標還差 20 萬，大約再 2 案。照你最近做完的 5 案，一案大概賺 12 萬。')
  })

  it('does not promise cases that would only be done next year', () => {
    expect(text({ newCaseFinishOn: '2027-01-20' })).toBe('今年已經留下 52 萬，手上的案子做完大概到 80 萬，離目標還差 20 萬。照你最近做完的 5 案，一案大概賺 12 萬，還差的大約是 2 案。不過現在才接的案子，照平常 12 週要做到 2027/1/20，會算明年的。')
  })

  it('says at most and at least when costs are missing, unless other cases are left out', () => {
    const atMost = { inHand: [found(2, { atMost: true })] }
    expect(text(atMost)).toContain('做完最多到 80 萬，離目標至少還差 20 萬')
    expect(text({ ...atMost, unsure: [found(3, { unsure: 'no_costs' })] })).toContain('做完大概到 80 萬，離目標還差 20 萬')
  })

  it('does not call the earned part exact while finished cases still wait for costs', () => {
    const done = [found(1, { completed: true, costsIncomplete: true })]
    expect(text({ done })).toContain('今年到現在大約留下 52 萬，')
    expect(text({ done, inHand: [found(2, { atMost: true })] })).toContain('今年到現在大約留下 52 萬，手上的案子做完大概到 80 萬，離目標還差 20 萬')
  })

  it('gives no number of cases without enough cases to go by', () => {
    expect(text({ usual: { profit: 0, cases: 0, finished: false } })).toContain('還差 20 萬。做完的案子還不夠多，算不出大約還要幾案。')
    expect(text({ usual: { profit: -5000, cases: 3, finished: true } })).toContain('最近的案子沒有賺錢，算不出大約還要幾案。')
  })

  it('works without a goal, before anything is done, at a loss, and past the goal', () => {
    expect(text({ goal: 0 })).toBe('今年已經留下 52 萬，手上的案子做完大概到 80 萬。')
    expect(text({ goal: 0, earned: 0, byYearEnd: 0, studioCostsPaid: 0, done: [], inHand: [] })).toBe('今年還沒有做完的案子。')
    expect(text({ goal: 0, earned: 0, byYearEnd: 0, studioCostsPaid: 0, done: [], inHand: [], unsure: [found(3, { completed: true, unsure: 'few_expenses' })] })).toBe('今年做完的案子還看不準。')
    expect(text({ goal: 0, earned: -35_000, byYearEnd: -5000 })).toBe('今年到現在還差 3.5 萬才打平，手上的案子做完還差 0.5 萬才打平。')
    expect(text({ goal: 0, inHand: [], studioCostsAhead: 100_000, byYearEnd: 423_400 })).toBe('今年已經留下 52 萬，年底前的開銷付完剩 42 萬。')
    expect(text({ goal: 700_000 })).toBe('今年已經留下 52 萬，手上的案子做完大概到 80 萬，會超過目標 10 萬。')
    expect(text({ goal: 800_000 })).toContain('，剛好到目標。')
    expect(text({ goal: 500_000 })).toContain('，目標已經達到了。')
  })
})

describe('yearPicture', () => {
  it('draws the missing part as one box for each usual case', () => {
    const picture = yearPicture(year)
    expect(picture).toMatchObject({ toPay: 0, goalAt: 100 })
    expect((picture?.solid ?? 0) + (picture?.ahead ?? 0) + (picture?.gap ?? 0)).toBeCloseTo(100)
    expect(picture?.boxes).toHaveLength(2)
    expect(picture?.boxes.reduce((sum, size) => sum + size, 0)).toBeCloseTo(100)
  })

  it('marks what the studio still has to pay, and draws nothing for an empty year', () => {
    expect(yearPicture({ ...year, goal: 0, byYearEnd: 423_400 })).toMatchObject({ ahead: 0, gap: 0, goalAt: null })
    expect(yearPicture({ ...year, goal: 0, byYearEnd: 423_400 })?.toPay).toBeGreaterThan(0)
    expect(yearPicture({ ...year, goal: 0, earned: 0, byYearEnd: 0 })).toBeNull()
    expect(yearPicture({ ...year, earned: -50_000, byYearEnd: -10_000 })).toMatchObject({ solid: 0, ahead: 0, gap: 100, boxes: [100] })
  })
})

describe('the cases behind the year', () => {
  it('names why a case is not counted and links to where to fix it', () => {
    expect(unsureText(found(3, { unsure: 'no_costs' }))).toBe('簽了，但還沒有成本')
    expect(yearCaseLink(found(3, { unsure: 'no_finish' }))).toBe('/cases/3/edit?return=%2Fmoney%2Fgoal#case-dates')
    expect(yearCaseLink(found(3, { unsure: 'few_expenses', completed: true }))).toBe('/cases/3?tab=expenses')
    expect(yearCaseLink(found(3, { completed: true }))).toBe('/cases/3/lookback')
  })

  it('tells when a case counts', () => {
    expect(yearCaseNote(found(1), year.today)).toBe('預計 9/30 做完')
    expect(yearCaseNote(found(1, { on: '2027-02-03' }), year.today)).toBe('預計 2027/2/3 做完')
    expect(yearCaseNote(found(1, { on: year.today }), year.today)).toBe('等驗收，先算今年')
    expect(yearCaseNote(found(1, { completed: true, on: '2026-02-03', costsIncomplete: true }), year.today)).toBe('2/3 驗收・支出還沒記齊')
    expect(yearCaseNote(found(1, { atMost: true }), year.today)).toBe('預計 9/30 做完・成本還看不準')
  })

  it('rounds to what can be known', () => {
    expect([523_400, 99_400, 0, 400, -35_000, 12_345_678].map((amount) => wanText(amount).replace('\u00a0', ' '))).toEqual(['52 萬', '9.9 萬', '0', '0', '−3.5 萬', '1,235 萬'])
  })
})

describe('yearEffectText', () => {
  const next = { total: 1_050_000, costPercent: 70, startOn: '2026-07-01', weeks: 10 } as NextCase
  const effect = (change: Partial<YearGoal> = {}, plan: Partial<NextCase> = {}) => yearEffectText({ ...year, ...change }, { ...next, ...plan }).replaceAll('\u00a0', ' ')

  it('shows what one more case does to this year', () => {
    expect(effect()).toBe('這案大概賺 32 萬，今年大概從 80 萬變成 112 萬，超過目標 12 萬。')
    expect(effect({ goal: 2_000_000 })).toContain('離目標還差 88 萬。')
    expect(effect({ goal: 0 })).toBe('這案大概賺 32 萬，今年大概從 80 萬變成 112 萬。')
  })

  it('puts a case that ends next year in next year', () => {
    expect(effect({}, { startOn: '2026-12-01' })).toBe('這案 2027/2/8 才做完，大概賺 32 萬，算明年的；今年還是大概留下 80 萬。')
  })

  it('leaves the business tax out for a studio that issues invoices', () => {
    expect(nextCaseProfit(next, true)).toBe(265_000)
    expect(nextCaseProfit(next, false)).toBe(315_000)
  })
})
