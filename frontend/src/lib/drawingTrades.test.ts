import { describe, expect, it } from 'vitest'
import { guessDrawingTrades } from './drawingTrades.ts'

describe('guessDrawingTrades', () => {
  it.each([
    ['水電配置圖', ['水電']],
    ['01_插座開關圖 v2', ['水電']],
    ['天花燈具圖', ['水電', '木作']],
    ['浴室地磚計畫', ['泥作']],
    ['主臥衣櫃立面', ['系統櫃']],
    ['木地板鋪面圖', ['木地板']],
    ['平面配置圖', []],
    ['IMG_0412', []],
  ])('reads %s', (name, trades) => {
    expect(guessDrawingTrades(name, [])).toEqual(trades)
  })

  it('writes the trade the way this case books it', () => {
    expect(guessDrawingTrades('主臥衣櫃立面', ['木作工程'])).toEqual(['木作工程'])
    expect(guessDrawingTrades('水電燈具圖', ['水電', '燈具'])).toEqual(['水電', '燈具'])
  })
})
