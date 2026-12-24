import { describe, expect, it } from 'vitest'
import { describeDefect, guessDefectTrade, wordsFor } from './defectWords.ts'

const trades = ['油漆', '木作工程', '水電']

describe('the words for a defect', () => {
  it('guess the trade: what was named, then what this case chose last time, then the usual trade', () => {
    expect(guessDefectTrade(['漏漆'], '', [], trades)).toBe('油漆')
    expect(guessDefectTrade(['歪了'], '插座', [], trades)).toBe('水電')
    expect(guessDefectTrade(['刮傷'], '', [], trades)).toBe('木作工程')
    const earlier = [
      { id: 1, description: '刮傷', trade: '木作' },
      { id: 4, description: '刮傷、縫隙', trade: '鋁窗' },
      { id: 5, description: '刮傷', trade: '' },
    ]
    expect(guessDefectTrade(['刮傷'], '', earlier, trades)).toBe('鋁窗')
    expect(guessDefectTrade(['空心'], '', [], trades)).toBe('泥作')
    expect(guessDefectTrade([], '', earlier, trades)).toBe('')
    expect(guessDefectTrade([], '怪怪的', earlier, trades)).toBe('')
  })

  it('are listed per trade and never drop a picked one', () => {
    expect(wordsFor('')).toContain('漏漆')
    expect(wordsFor('水電工程', ['刮傷']).slice(0, 2)).toEqual(['刮傷', '面板歪'])
    expect(describeDefect(['刮傷', '縫隙'], ' 左下角 ')).toBe('刮傷、縫隙、左下角')
    expect(describeDefect([], ' ')).toBe('')
  })
})
