import { describe, expect, it } from 'vitest'
import { exclusionIdeas, exclusionsInTerms, exclusionText, maxExclusions, withExclusions } from './exclusions.ts'

const line = (trade: string, name: string) => ({ trade, name })

describe('exclusionText', () => {
  it('keeps only what is left out, because the heading already says so', () => {
    expect(['3. 不含冷氣設備。', '本報價不包含：管委會保證金', '- 燈具；', '廚具不含龍頭', ' 窗簾  與軌道 '].map(exclusionText)).toEqual(['冷氣設備', '管委會保證金', '燈具', '廚具不含龍頭', '窗簾 與軌道'])
    expect(exclusionText('不含')).toBe('')
  })
})

describe('withExclusions', () => {
  it('adds each line once and stops at the limit', () => {
    expect(withExclusions(['燈具'], ['不含燈 具', '窗簾', ''])).toEqual(['燈具', '窗簾'])
    expect(withExclusions([], Array.from({ length: 50 }, (_, index) => `第${index}`))).toHaveLength(maxExclusions)
  })
})

describe('exclusionsInTerms', () => {
  it('takes the lines that start with 不含 and closes the numbering', () => {
    const terms = '1. 本報價未含 5% 營業稅，如需開立發票另計。\n2. 不含冷氣設備、管委會保證金（押金、清潔費）。\n3. 報價有效期限 30 天。\n4. 不含龍頭，由業主自備。'
    expect(exclusionsInTerms(terms)).toEqual({
      found: ['冷氣設備', '管委會保證金（押金、清潔費）', '龍頭，由業主自備'],
      rest: '1. 本報價未含 5% 營業稅，如需開立發票另計。\n2. 報價有效期限 30 天。',
    })
  })

  it('leaves the terms alone when there is nothing to move, or when terms point at each other by number', () => {
    const terms = '1. 系統櫃不含檯面時另計。\n2. 付款依合約。'
    expect(exclusionsInTerms(terms)).toEqual({ found: [], rest: terms })
    expect(exclusionsInTerms('1. 不含燈具\n2. 甲\n3. 依第 2 條辦理').rest).toBe('2. 甲\n3. 依第 2 條辦理')
  })
})

describe('exclusionIdeas', () => {
  it('fits the trades, starts with what the designer wrote before and drops what the quote includes', () => {
    const ideas = exclusionIdeas(['窗簾'], [line('系統櫃', '衣櫃'), line('空調', '冷氣配管')], { past: [{ text: '社區電梯保護', quotes: 3 }], estimated: ['鋁窗'] })
    expect(ideas.slice(0, 2)).toEqual(['鋁窗', '社區電梯保護'])
    expect(ideas).toContain('系統櫃不含檯面')
    expect(ideas).not.toContain('窗簾')
    expect(ideas).not.toContain('冷氣設備與配管')
    expect(ideas).not.toContain('廚具不含龍頭')
  })

  it('does not offer again what is already covered in other words', () => {
    expect(exclusionIdeas(['冷氣設備', '冷氣配管'], [], {})).not.toContain('冷氣設備與配管')
    expect(exclusionIdeas(['冷氣設備'], [], {})).toContain('冷氣設備與配管')
  })
})
