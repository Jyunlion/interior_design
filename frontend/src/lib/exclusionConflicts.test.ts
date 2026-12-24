import { describe, expect, it } from 'vitest'
import { exclusionConflicts } from './exclusionConflicts.ts'

function clash(exclusion: string, ...names: string[]): string | undefined {
  return exclusionConflicts([exclusion], names.map((name) => ({ trade: '', name })))[0]?.item
}

describe('exclusionConflicts', () => {
  it.each([
    ['冷氣配管', '冷氣配管'],
    ['冷氣設備與配管', '客廳冷氣銅管配管'],
    ['冷氣設備與配管', '分離式冷氣'],
    ['燈具', 'LED 崁燈'],
    ['窗簾', '客廳調光簾'],
    ['家電', '洗碗機'],
    ['廚具不含龍頭', '廚房龍頭'],
    ['系統櫃不含檯面', '系統櫃人造石檯面'],
    ['管委會保證金與清潔費', '管委會清潔費'],
    ['保護以外的公設清潔', '公設清潔'],
    ['活動家具', '活動家具（沙發）'],
    ['清潔', '細部清潔'],
  ])('不含%s speaks against %s', (exclusion, name) => {
    expect(clash(exclusion, '乳膠漆', name)).toBe(name)
  })

  it.each([
    ['冷氣設備與配管', '冷氣專用迴路'],
    ['冷氣設備與配管', '水電配管'],
    ['冷氣設備與配管', '木作冷氣包管'],
    ['冷氣設備', '冷氣排水管'],
    ['燈具', '燈具迴路配線'],
    ['燈具', '燈具安裝工資'],
    ['燈具', '間接照明燈溝'],
    ['窗簾', '窗簾盒'],
    ['家電', '冰箱插座'],
    ['家電', '系統電器櫃'],
    ['家電', '電視牆'],
    ['廚具不含龍頭', '浴室龍頭'],
    ['廚具不含龍頭', '廚具'],
    ['系統櫃不含檯面', '廚具檯面'],
    ['管委會保證金與清潔費', '完工清潔費'],
    ['保護以外的公設清潔', '公設保護'],
    ['衛浴設備', '馬桶移位配管'],
    ['廚具', '舊廚具拆除'],
    ['拆除後才發現的壁癌與漏水', '壁癌處理'],
    ['五金', '系統櫃（不含五金）'],
    ['龍頭', '面盆不含龍頭'],
  ])('不含%s has nothing to do with %s', (exclusion, name) => {
    expect(clash(exclusion, name)).toBeUndefined()
  })

  it('leaves out what is taken off the quote and names the item to look at', () => {
    expect(exclusionConflicts(['窗簾', '家電'], [{ key: 'a', trade: '', name: '捲簾', deduction: true }, { key: 'b', trade: '', name: ' 冰箱 ' }])).toEqual([{ exclusion: '家電', item: '冰箱', key: 'b' }])
  })
})
