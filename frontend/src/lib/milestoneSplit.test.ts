import { describe, expect, it } from 'vitest'
import { amountOfPercent, parsePercent, percentText, renamedStepsText, splitByPercents, splitPresets, stepsForQuoteTrades, termsMismatchWarning, termsSchedule } from './milestoneSplit.ts'

describe('splitByPercents', () => {
  it('splits the contract total and puts the remainder on the last period', () => {
    const three = splitPresets.find((preset) => preset.key === 'three')!
    expect(splitByPercents(100001, three.steps)).toEqual([
      { name: '簽約', amount: 30000, percentMilli: 30000 },
      { name: '木作進場', amount: 40000, percentMilli: 40000 },
      { name: '完工驗收', amount: 30001, percentMilli: 30000 },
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
    expect(parsePercent('３０％')).toBe(30)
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

describe('stepsForQuoteTrades', () => {
  const preset = (key: string) => splitPresets.find((candidate) => candidate.key === key)!.steps
  const names = (key: string, items: { trade: string; amount: number }[]) => stepsForQuoteTrades(preset(key), items).steps.map((step) => step.name)

  it('keeps template names when the quote has the trade or no trades yet', () => {
    expect(names('three', [{ trade: '木工', amount: 1000 }])).toEqual(['簽約', '木作進場', '完工驗收'])
    expect(stepsForQuoteTrades(preset('three'), []).renamed).toEqual([])
    expect(names('six', [{ trade: '水電', amount: 1000 }])).toEqual(preset('six').map((step) => step.name))
  })

  it('uses the largest quote trade when the template trade is missing', () => {
    const result = stepsForQuoteTrades(preset('three'), [
      { trade: '拆除', amount: 8000 },
      { trade: '水電工程', amount: 12000 },
      { trade: '水電', amount: 10000 },
    ])
    expect(result.steps.map((step) => step.name)).toEqual(['簽約', '水電進場', '完工驗收'])
    expect(result.steps[1]).toEqual({ name: '水電進場', percent: 40 })
    expect(renamedStepsText(result.renamed)).toBe('「木作進場」改叫「水電進場」')
  })

  it('never names a later step after a trade that comes earlier on site', () => {
    expect(names('four', [{ trade: '拆除', amount: 50000 }, { trade: '水電', amount: 1000 }])).toEqual(['簽約', '水電完成', '施工中期', '驗收尾款'])
    expect(names('four', [{ trade: '水電', amount: 1000 }, { trade: '油漆', amount: 900 }, { trade: '系統櫃', amount: 5000 }])).toEqual(['簽約', '水電完成', '系統櫃完成', '驗收尾款'])
  })

  it('keeps the trades of a combined step that the quote has', () => {
    expect(names('five', [{ trade: '水電', amount: 1000 }, { trade: '木作', amount: 1000 }])).toEqual(['簽約', '水電完成', '木作完成', '完工驗收', '保固金'])
  })

  it('falls back to neutral names without reusing a trade another step names', () => {
    expect(names('five', [{ trade: '木作', amount: 1000 }])).toEqual(['簽約', '施工中期', '木作完成', '完工驗收', '保固金'])
    expect(names('four', [{ trade: '保護', amount: 0 }, { trade: '油漆', amount: 0 }, { trade: '', amount: 500 }, { trade: '清潔', amount: 500 }])).toEqual(['簽約', '清潔完成', '施工中期', '驗收尾款'])
  })
})
