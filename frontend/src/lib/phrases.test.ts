import { describe, expect, it } from 'vitest'
import { appendPhrase, groupPhrases, pickTrade, tradeLabel } from './phrases.ts'

const phrases = [
  { id: 1, trade: '拆除', phrase: '拆除完成' },
  { id: 2, trade: '水電', phrase: '水電配管完成' },
  { id: 3, trade: '拆除', phrase: '廢料清運完成' },
  { id: 4, trade: '', phrase: '業主到場確認' },
]

describe('phrases', () => {
  it('groups by trade in first-seen order', () => {
    const groups = groupPhrases(phrases)
    expect(groups.map((group) => group.trade)).toEqual(['拆除', '水電', ''])
    expect(groups[0].phrases.map((phrase) => phrase.phrase)).toEqual(['拆除完成', '廢料清運完成'])
    expect(tradeLabel('')).toBe('其他')
  })

  it('keeps the chosen trade, else prefers a trade on site that day', () => {
    const groups = groupPhrases(phrases)
    expect(pickTrade(groups, '水電', ['拆除'])).toBe('水電')
    expect(pickTrade(groups, '油漆', ['木作', '水電'])).toBe('水電')
    expect(pickTrade(groups, null, ['水電工程'])).toBe('水電')
    expect(pickTrade(groups, null, [])).toBe('拆除')
    expect(pickTrade([], null, ['水電'])).toBeNull()
  })

  it('appends on a new line, or right after a trade heading', () => {
    expect(appendPhrase('', '泥作打底')).toBe('泥作打底')
    expect(appendPhrase('拆除完成\n\n', '泥作打底')).toBe('拆除完成\n泥作打底')
    expect(appendPhrase('拆除完成\n水電：', '水電配管完成')).toBe('拆除完成\n水電：水電配管完成')
  })
})
