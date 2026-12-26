import { describe, expect, it } from 'vitest'
import type { CatalogItem, LightInput } from '../api/types.ts'
import { duplicateItem, toDraftItems, toLineItems } from './items.ts'
import { lightCatalogOptions, lightQuote, lightsForQuote } from './lightQuote.ts'
import { blankLight } from './lights.ts'
import { applyChanges, applyPlans, changesSince, planFor } from './listQuote.ts'
import { listDetailText } from './tradeGroups.ts'

const light = (space: string, change: Partial<LightInput> = {}): LightInput => ({ ...blankLight(space), ...change })
const lights = [
  light('客廳', { quantity: 6 }),
  light('主臥', { quantity: 4 }),
  light('客廳', { quantity: 2, purpose: '走道' }),
  light('廚房', { quantity: 4, watts: 12 }),
  light('客廳', { kind: '燈條', watts: 10, lengthCm: 323 }),
  light('主臥', { kind: '燈條', watts: 10, lengthCm: null, purpose: '床頭' }),
  light('全室', { kind: '業主想加', purpose: '夜燈' }),
]
const { counts, note } = lightsForQuote(lights)
const [nine, , strip] = counts
let nextId = 0
const item = (trade: string, name: string, unit: string, change: Partial<CatalogItem> = {}): CatalogItem => {
  nextId += 1
  return { id: nextId, trade, name, unit, unitPrice: 650, brandModel: '', unitCost: 0, useCount: 0, ...change }
}

describe('lightQuote', () => {
  it('counts lamps by kind and watts, strips by length, and says what it left out', () => {
    expect(counts.map(({ kind, count, unit }) => [kind, count, unit])).toEqual([['嵌燈 9W', 12, '盞'], ['嵌燈 12W', 4, '盞'], ['燈條', 323, '公尺']])
    expect(lightQuote.detailText(nine)).toBe('客廳 8 盞、主臥 4 盞')
    expect(lightQuote.countText(strip)).toBe('燈條 3.3 公尺')
    expect(note).toBe('還沒填長度，沒算進去：主臥床頭')
  })

  it('offers lamps by the piece and strips by the metre, not the wiring or the cove', () => {
    const lamp = item('燈具', '崁燈', '組')
    const exact = item('燈具', '嵌燈 9W', '盞')
    const tape = item('燈具', '鋁擠型燈條', '公尺')
    const catalog = [lamp, exact, tape, item('水電', '嵌燈迴路配線', '處'), item('木作', '間接照明燈溝', '尺'), item('燈具', '吊燈', '組'), item('燈具', '燈條安裝', '式')]
    expect(lightCatalogOptions('嵌燈 9W', catalog)).toEqual([exact, lamp])
    expect(lightCatalogOptions('燈條', catalog)).toEqual([tape])
  })

  it('carries the counts into a draft line, and updates it when the list changes', () => {
    const [line, tape] = applyPlans(lightQuote, [], [nine, strip].map((count) => planFor(lightQuote, count, { price: '650' }, [], [])))
    expect(line).toMatchObject({ trade: '燈具', name: '嵌燈 9W', unit: '盞', quantity: '12', unitPrice: '650', light: { kind: '嵌燈 9W', count: 12 } })
    expect(tape).toMatchObject({ unit: '公尺', quantity: '3.3', light: { kind: '燈條', count: 323 } })
    const { items } = toLineItems([line, tape])
    expect(items.map(({ lightKind, lightAmount, listDetail }) => [lightKind, lightAmount, listDetail])).toEqual([['嵌燈 9W', 12, '客廳 8 盞、主臥 4 盞'], ['燈條', 323, '客廳 323 cm']])
    const saved = toDraftItems(items)
    expect(changesSince(lightQuote, saved, counts)).toEqual([])
    const more = lightsForQuote([light('客廳', { quantity: 10 }), light('客廳', { kind: '燈條', lengthCm: 410 })]).counts
    const changes = changesSince(lightQuote, saved, more)
    expect(changes.map(lightQuote.changeText)).toEqual(['嵌燈 9W：原本 12 盞（報價寫 12 盞），現在 10 盞', '燈條：原本 323 cm（報價寫 3.3 公尺），現在 410 cm'])
    expect(applyChanges(lightQuote, saved, changes).map(({ quantity }) => quantity)).toEqual(['10', '4.1'])
    expect(duplicateItem(line).light).toBeUndefined()
    expect(listDetailText('客廳 8 盞、主臥 4 盞')).toBe('含：客廳\u00a08\u00a0盞、主臥\u00a04\u00a0盞')
  })
})
