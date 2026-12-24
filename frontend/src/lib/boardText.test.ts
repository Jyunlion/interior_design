import { describe, expect, it } from 'vitest'
import { withoutPrices, wrapText } from './boardText.ts'

const measure = (text: string, size: number) => [...text].reduce((width, letter) => width + (/[\u0020-\u007e]/.test(letter) ? size / 2 : size), 0)
const wrap = (text: string, letters: number, lines = 3) => wrapText(text, letters * 10, lines, 10, false, measure)

describe('wrapText', () => {
  it('breaks Chinese anywhere and keeps a size or model number whole', () => {
    expect(wrap('義大利灰石紋磚 600×1200 mm', 8)).toEqual(['義大利灰石紋磚', '600×1200 mm'])
    expect(wrap('清水模灰 QS-1024 霧面', 6)).toEqual(['清水模灰', 'QS-1024 霧面'])
  })

  it('never starts a line with closing punctuation or ends one with an opening bracket', () => {
    expect(wrap('霧面超耐磨，寬版', 5)).toEqual(['霧面超耐', '磨，寬版'])
    expect(wrap('手工磚面（霧綠）', 5)).toEqual(['手工磚面', '（霧綠）'])
  })

  it('does not leave one letter alone on the last line', () => {
    expect(wrap('手工窯變磚錯縫貼', 7)).toEqual(['手工窯變磚錯', '縫貼'])
  })

  it('shortens what does not fit and splits a word longer than the line', () => {
    expect(wrap('胡桃木超耐磨地板寬版', 5, 1)).toEqual(['胡桃木超…'])
    expect(wrap('ABCDEFGHIJKLMNOP', 5)).toEqual(['ABCDEFGHIJ', 'KLMNOP'])
    expect(wrap('', 5)).toEqual([])
  })
})

describe('withoutPrices', () => {
  it.each([
    ['米灰 遮光率 70% NT$480/碼', '米灰 遮光率 70%'],
    ['霧面灰，每坪 3,200 元', '霧面灰'],
    ['冠軍 60x60（NT$ 1,800／坪）', '冠軍 60x60'],
    ['卡拉拉白 1.2萬', '卡拉拉白'],
    ['單價：850元/片 霧面', '霧面'],
  ])('drops the price in %s', (text, expected) => {
    expect(withoutPrices(text)).toBe(expected)
  })

  it.each(['1200×195 mm 霧面', '冠軍 60x60 霧面灰', 'QS-1024', '3 元件組合', '檯面厚 20 mm'])('leaves %s alone', (text) => {
    expect(withoutPrices(text)).toBe(text)
  })
})
