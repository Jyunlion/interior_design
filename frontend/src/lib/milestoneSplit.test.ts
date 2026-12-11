import { describe, expect, it } from 'vitest'
import { amountOfPercent, parsePercent, percentText, splitByPercents, splitPresets, termsMismatchWarning, termsSchedule } from './milestoneSplit.ts'

describe('splitByPercents', () => {
  it('splits the contract total and puts the remainder on the last period', () => {
    const three = splitPresets.find((preset) => preset.key === 'three')!
    expect(splitByPercents(100001, three.steps)).toEqual([
      { name: '簽約', amount: 30000 },
      { name: '木作進場', amount: 40000 },
      { name: '完工驗收', amount: 30001 },
    ])
  })

  it('keeps every preset at 100 percent', () => {
    for (const preset of splitPresets) {
      expect(preset.steps.reduce((sum, step) => sum + step.percent, 0)).toBe(100)
      expect(splitByPercents(987654, preset.steps).reduce((sum, part) => sum + part.amount, 0)).toBe(987654)
    }
  })
})

describe('percent helpers', () => {
  it('rounds amounts and shows one decimal', () => {
    expect(amountOfPercent(333333, 30)).toBe(100000)
    expect(percentText(30000, 100000)).toBe('30%')
    expect(percentText(12345, 100000)).toBe('12.3%')
    expect(percentText(1, 0)).toBe('')
  })

  it('parses percentages up to 100', () => {
    expect(parsePercent('30')).toBe(30)
    expect(parsePercent('12.5%')).toBe(12.5)
    expect(parsePercent('120')).toBeNull()
    expect(parsePercent('abc')).toBeNull()
  })
})

describe('termsSchedule', () => {
  it('finds a run of percentages that adds up to 100', () => {
    expect(termsSchedule('付款方式：簽約 30%、木作進場 40%、完工驗收 30%')).toEqual([30, 40, 30])
  })

  it('skips unrelated percentages such as sales tax', () => {
    expect(termsSchedule('1. 本報價未含 5% 營業稅。\n2. 付款：簽約 30％\n木作 40％\n完工 30％')).toEqual([30, 40, 30])
  })

  it('ignores text without a schedule', () => {
    expect(termsSchedule('本報價未含 5% 營業稅，有效 30 天。付款依合約分期辦理。')).toBeNull()
    expect(termsSchedule('保固金 100%')).toBeNull()
  })
})

describe('termsMismatchWarning', () => {
  const terms = '簽約 30%、木作進場 40%、完工驗收 30%'

  it('warns when the milestones use other percentages', () => {
    expect(termsMismatchWarning(terms, [20000, 20000, 20000, 20000, 15000, 5000], 100000)).toBe(
      '報價條款寫的分期是 30/40/30，和付款節點不同，業主兩邊都看得到。',
    )
  })

  it('stays quiet when the milestones follow the terms', () => {
    expect(termsMismatchWarning(terms, [30000, 40000, 30001], 100001)).toBe('')
    expect(termsMismatchWarning('付款依合約分期辦理', [20000, 80000], 100000)).toBe('')
  })
})
