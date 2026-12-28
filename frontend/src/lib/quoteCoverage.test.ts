import { describe, expect, it } from 'vitest'
import { airconQuote } from './airconQuote.ts'
import { cabinetQuote } from './cabinetQuote.ts'
import { doorQuote } from './doorQuote.ts'
import { blankItem, type DraftItem } from './items.ts'
import { lightQuote } from './lightQuote.ts'
import type { ListCount, QuoteList } from './listQuote.ts'
import { outletQuote } from './outletQuote.ts'
import { notInQuote } from './quoteCoverage.ts'
import { surfaceQuote } from './surfaceQuote.ts'

const line = (name: string, trade = '', over: Partial<DraftItem> = {}): DraftItem => ({ ...blankItem(trade), name, unit: '式', quantity: '1', unitPrice: '1000', ...over })
const count = (kind: string, over: Partial<ListCount> = {}): ListCount => ({ kind, unit: '台', count: 1, spaces: [{ space: '主臥', count: 1 }], ...over })
const missing = (list: QuoteList, kind: string, ...items: DraftItem[]) => notInQuote(list, [count(kind)], items).length === 1

describe('list rows that the quote does not cover', () => {
  it.each([
    ['分離式冷氣', '空調'], ['冷氣安裝', '空調'], ['冷氣安裝', '水電'], ['冷氣設備（含配管、安裝架）', '空調'], ['冷氣主機及配管', '空調'], ['空調工程', ''], ['大金一對一', ''], ['大金 RXM28 變頻', '空調'], ['舊冷氣更換', '空調'], ['分離式冷氣含安裝配管', ''],
  ])('takes %s (%s) as the air-con', (name, trade) => {
    expect(missing(airconQuote, '壁掛式 2.8 kW', line(name, trade))).toBe(false)
  })

  it.each([
    ['冷氣配管', '空調'], ['冷氣迴路', '水電'], ['冷氣專用插座', '水電'], ['舊冷氣拆除', '拆除'], ['冷氣排水管', '水電'], ['冷氣包管木作', '木作'], ['冷氣配管及安裝架', '空調'], ['壁掛馬桶', '衛浴'], ['落地窗', '鋁窗'], ['天花板', '木作'],
  ])('does not take %s (%s) as the air-con', (name, trade) => {
    expect(missing(airconQuote, '壁掛式 2.8 kW', line(name, trade))).toBe(true)
  })

  it.each([
    ['房間門', '房間門'], ['房間門', '室內門'], ['房間門', '主臥房門更換'], ['房間門', '房間門（含門鎖五金）'], ['房間門', '木門片'], ['房間門', '門片及門框'], ['房間門', '木作工程'], ['浴室門', '浴室塑鋼門'], ['浴室門', '室內門'], ['推拉門', '廚房玻璃拉門'], ['穀倉門', '穀倉門'], ['防火門', '防火門'], ['隱藏門', '隱藏式房門'],
  ])('finds the %s in %s', (kind, name) => {
    expect(missing(doorQuote, kind, line(name))).toBe(false)
  })

  it.each([
    ['房間門', '房間門拆除'], ['房間門', '房門噴漆'], ['房間門', '門鎖五金'], ['房間門', '鋁門窗'], ['房間門', '玄關大門'], ['房間門', '系統櫃門片'], ['房間門', '鞋櫃'], ['浴室門', '房間門'], ['房間門', '浴室門'], ['防火門', '房間門'],
  ])('still misses the %s when there is only %s', (kind, name) => {
    expect(missing(doorQuote, kind, line(name))).toBe(true)
  })

  it.each([
    ['嵌燈 9W', '崁燈', false], ['嵌燈 9W', 'LED 燈具安裝', false], ['嵌燈 9W', '嵌燈開孔', true], ['吊燈 8W', '嵌燈', true], ['燈條', '間接光燈帶', false], ['燈條', '燈具迴路', true], ['嵌燈 9W', '燈具工程', false],
  ])('light %s against %s', (kind, name, expected) => {
    expect(missing(lightQuote, kind, line(name))).toBe(expected)
  })

  it.each([
    ['雙插', '插座新增', false], ['雙插', '全室開關插座更新', false], ['單切開關', '開關新增', false], ['網路', '插座新增', true], ['網路', '弱電配置', false], ['雙插', '插座移位', true], ['雙插', '水電工程', false], ['雙插', '全室水電更新', false], ['雙插', '電視牆', true], ['專用迴路', '冷氣專用迴路', true], ['專用迴路', '廚房專用迴路', false],
  ])('outlet %s against %s', (kind, name, expected) => {
    expect(missing(outletQuote, kind, line(name))).toBe(expected)
  })

  it.each([
    ['系統櫃 高櫃', '衣櫃', false], ['系統櫃 高櫃', '系統櫃', false], ['木作 高櫃', '系統衣櫃', false], ['系統櫃 矮櫃', '衣櫃', true], ['系統櫃 矮櫃', '電視矮櫃', false], ['廚具 吊櫃', '廚具', false], ['系統櫃 高櫃', '廚具', true], ['系統櫃 高櫃', '舊衣櫃拆除', true], ['系統櫃 高櫃', '衣櫃門片', true], ['廚具 吊櫃', '系統吊櫃', true], ['廚具 矮櫃', '流理台下櫃', false],
  ])('cabinet %s against %s', (kind, name, expected) => {
    expect(missing(cabinetQuote, kind, line(name))).toBe(expected)
  })

  it('finds a cabinet by the name it has on the list, whatever its form', () => {
    const shoes = count('系統櫃 半高櫃', { spaces: [{ space: '玄關鞋櫃', count: 120 }] })
    expect(notInQuote(cabinetQuote, [shoes], [line('鞋櫃', '木作', { space: '玄關' })])).toEqual([])
    expect(notInQuote(cabinetQuote, [shoes], [line('鞋櫃', '木作', { space: '主臥' })])).toEqual([shoes])
  })

  it.each([
    ['KD 超耐磨地板（地板）', '木地板', '超耐磨木地板', '木作', false],
    ['KD 超耐磨地板（地板）', '木地板', '地坪磁磚鋪設', '泥作', true],
    ['馬可貝里 60x60（地板）', '泥作', '地坪磁磚鋪設', '泥作', false],
    ['馬可貝里 60x60（地板）', '泥作', '浴室磁磚鋪貼', '泥作', false],
    ['馬可貝里 60x60（牆面）', '泥作', '地磚鋪設', '泥作', true],
    ['得利乳膠漆（牆面）', '油漆', '全室油漆', '油漆', false],
    ['得利乳膠漆（牆面）', '油漆', '天花板乳膠漆', '油漆', true],
    ['KD 超耐磨地板（地板）', '木地板', '地板保護', '保護', true],
    ['白色踢腳板（踢腳）', '木作', '踢腳板', '木作', false],
  ])('surface %s against %s %s', (kind, trade, name, lineTrade, expected) => {
    expect(notInQuote(surfaceQuote, [count(kind, { trade, unit: '坪' })], [line(name, lineTrade)]).length === 1).toBe(expected)
  })

  it('believes the link to the list first, and never lets one kind stand for another', () => {
    const linked = line('壁掛式 2.8 kW', '空調', { aircon: { kind: '壁掛式 2.8 kW', count: 1 } })
    expect(missing(airconQuote, '壁掛式 2.8 kW', linked)).toBe(false)
    expect(missing(airconQuote, '吊隱式 4.1 kW', linked)).toBe(true)
  })

  it('does not count a deduction or an unnamed line', () => {
    expect(missing(airconQuote, '壁掛式', line('冷氣設備', '空調', { deduction: true }), line(' ', '空調'))).toBe(true)
  })
})
