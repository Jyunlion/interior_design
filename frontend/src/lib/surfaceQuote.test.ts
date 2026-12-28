import { describe, expect, it } from 'vitest'
import type { CatalogItem, SurfaceChoice, SurfaceFinish, SurfaceSchedule } from '../api/types.ts'
import { duplicateItem, toDraftItems, toLineItems, type DraftItem } from './items.ts'
import { applyChanges, applyPlans, changesSince, keepQuoted, plansFor } from './listQuote.ts'
import { surfaceCatalogOptions, surfaceQuote, surfacesForQuote } from './surfaceQuote.ts'
import { listDetailText } from './tradeGroups.ts'

const room = (name: string, lengthCm: number, widthCm: number, heightCm = 280) => ({ name, lengthCm, widthCm, heightCm, note: '', openings: [] })
const finish = (space: string, surface: SurfaceFinish['surface'], change: Partial<SurfaceFinish>): SurfaceFinish => ({ id: 1, space, surface, part: '', widthCm: 0, heightCm: 0, selectionId: 0, material: '', wastePercent: 0, skipped: false, ...change })
const wood: SurfaceChoice = { id: 1, location: '全室', item: '木地板', spec: '橡木', trade: '木作', options: 1, status: 'waiting' }
const tile: SurfaceChoice = { ...wood, id: 2, location: '浴室', item: '地壁磚', trade: '泥作' }
const home: SurfaceSchedule = {
  rooms: [room('客廳', 500, 400), room('主臥', 400, 300, 0), room('主浴', 200, 150, 240)],
  choices: [wood, tile],
  finishes: [
    finish('客廳', 'floor', { selectionId: 1, wastePercent: 10 }),
    finish('主臥', 'floor', { selectionId: 1, wastePercent: 10 }),
    finish('主浴', 'floor', { selectionId: 2 }),
    finish('主浴', 'wall', { selectionId: 2 }),
    finish('主臥', 'wall', { material: '得利 A123' }),
    finish('客廳', 'skirting', { material: '木作踢腳' }),
    finish('主臥', 'skirting', { skipped: true }),
  ],
}
let nextId = 0
const catalogItem = (trade: string, name: string, unitPrice: number, unit = '坪'): CatalogItem => {
  nextId += 1
  return { id: nextId, trade, name, unit, unitPrice, brandModel: '', unitCost: 0, useCount: 0 }
}

describe('surfacesForQuote', () => {
  const { counts, note } = surfacesForQuote(home)
  const [floor, bathFloor, bathWall, skirting] = counts

  it('adds up the raw areas with waste before rounding', () => {
    expect(counts.map(({ kind, count, unit, trade }) => [kind, count, unit, trade])).toEqual([
      ['全室 木地板（地板）', 352_000, '坪', '木作'],
      ['浴室 地壁磚（地板）', 30_000, '坪', '泥作'],
      ['浴室 地壁磚（牆面）', 168_000, '坪', '泥作'],
      ['木作踢腳（踢腳）', 1800, '尺', '木作'],
    ])
    expect(surfaceQuote.countText(floor)).toBe('全室 木地板（地板） 10.6 坪')
    expect(surfaceQuote.detailText(floor)).toBe('客廳 6.7 坪（含損耗 10%）、主臥 4.0 坪（含損耗 10%）')
    expect(surfaceQuote.spacesText(floor)).toContain('先加總再取位是 10.6 坪')
    expect(surfaceQuote.spacesText(skirting)).not.toContain('先加總')
    expect(surfaceQuote.countText(bathFloor)).toBe('浴室 地壁磚（地板） 0.9 坪')
    expect(surfaceQuote.countText(bathWall)).toBe('浴室 地壁磚（牆面） 5.1 坪')
    expect(surfaceQuote.countText(skirting)).toBe('木作踢腳（踢腳） 59.4 尺')
    expect(surfaceQuote.roundings.map(({ round }) => round(floor.count, floor.kind))).toEqual(['10.6', '11'])
    expect(surfaceQuote.roundings.map(({ round }) => round(skirting.count, skirting.kind))).toEqual(['59.4', '60'])
  })

  it('names what it could not count', () => {
    expect(note).toBe('還沒量，沒算進去：主臥牆面。還沒選材料，沒算進去：客廳牆面、客廳天花、主臥天花、主浴天花、主浴踢腳。')
  })

  it('says which wall still has a window without its height, and does not deduct it', () => {
    const [living, bedroom, bath] = home.rooms
    const half = surfacesForQuote({ ...home, rooms: [living, bedroom, { ...bath, openings: [{ kind: 'window', widthCm: 90, heightCm: 0, count: 1 }] }] })
    expect(half.counts).toEqual(counts)
    expect(half.note).toBe(`主浴的窗還缺高度，還沒扣。${note}`)
  })

  it('keeps each number and its unit together in the client detail', () => {
    expect(listDetailText(surfaceQuote.detailText(floor))).toBe('含：客廳\u00a06.7\u00a0坪（含損耗 10%）、主臥\u00a04.0\u00a0坪（含損耗 10%）')
  })

  it('offers prices of the same trade, unit and surface only', () => {
    const planks = catalogItem('木作', '超耐磨木地板', 4500)
    const catalog = [planks, catalogItem('木作', '平釘天花板', 3800), catalogItem('拆除', '木地板拆除', 900), catalogItem('木作', '木地板保護', 100), catalogItem('泥作', '地坪磁磚鋪設', 5000), catalogItem('木作', '木地板', 100, 'm²'), catalogItem('木作', '踢腳板', 80, '尺')]
    expect(surfaceCatalogOptions(floor, catalog)).toEqual([planks])
    expect(surfaceCatalogOptions(skirting, catalog).map(({ name }) => name)).toEqual(['踢腳板'])
    expect(surfaceCatalogOptions(bathWall, catalog)).toEqual([])
  })
})

describe('surface lines in a quote', () => {
  const { counts } = surfacesForQuote(home)
  const floorLine = (lines: DraftItem[]) => lines.find(({ surface }) => surface?.kind === counts[0].kind)

  it('takes over one hand-typed line only once', () => {
    const typed: DraftItem = { key: 'q1', trade: '泥作', name: '磁磚鋪設', unit: '坪', quantity: '6', unitPrice: '5000', brandModel: '', note: '', deduction: false }
    const catalog = [catalogItem('泥作', '磁磚鋪設', 5000)]
    const both = [{ ...counts[1], kind: '磁磚鋪設（地板）' }, { ...counts[2], kind: '磁磚鋪設（牆面）' }]
    const lines = applyPlans(surfaceQuote, [typed], plansFor(surfaceQuote, both, {}, catalog, [typed]))
    expect(lines.map(({ quantity, surface }) => [quantity, surface?.kind])).toEqual([['0.9', '磁磚鋪設（地板）'], ['5.1', '磁磚鋪設（牆面）']])
  })

  it('remembers the area through saving, offers a later difference and can keep the quoted number', () => {
    const lines = applyPlans(surfaceQuote, [], plansFor(surfaceQuote, counts, {}, [], []))
    const saved = toDraftItems(toLineItems(lines.map((line) => ({ ...line, unitPrice: '100' }))).items)
    expect(changesSince(surfaceQuote, saved, counts)).toEqual([])
    expect(duplicateItem(saved[0]).surface).toBeUndefined()

    const bigger = surfacesForQuote({ ...home, rooms: [room('客廳', 600, 400), ...home.rooms.slice(1)] }).counts
    const changes = changesSince(surfaceQuote, saved, bigger)
    expect(changes.map(surfaceQuote.changeText)).toEqual([
      '全室 木地板（地板）：原本 10.6 坪（報價寫 10.6 坪），現在 12.0 坪',
      '木作踢腳（踢腳）：原本 59.4 尺（報價寫 59.4 尺），現在 66.0 尺',
    ])
    expect(floorLine(applyChanges(surfaceQuote, saved, changes))).toMatchObject({ quantity: '12', surface: { count: 396_000 } })
    expect(changesSince(surfaceQuote, keepQuoted(surfaceQuote, saved, changes), bigger)).toEqual([])
  })

  it('offers only a new detail when a room is renamed', () => {
    const lines = applyPlans(surfaceQuote, [], plansFor(surfaceQuote, counts, {}, [], []))
    const renamed = surfacesForQuote({ ...home, rooms: [room('起居室', 500, 400), ...home.rooms.slice(1)], finishes: home.finishes.map((line) => (line.space === '客廳' ? { ...line, space: '起居室' } : line)) }).counts
    const changes = changesSince(surfaceQuote, lines, renamed)
    expect(changes.every(({ detailOnly }) => detailOnly)).toBe(true)
    expect(floorLine(applyChanges(surfaceQuote, lines, changes))).toMatchObject({ quantity: '10.6', surface: { detail: '起居室 6.7 坪（含損耗 10%）、主臥 4.0 坪（含損耗 10%）' } })
  })
})
