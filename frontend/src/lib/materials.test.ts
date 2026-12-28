import { describe, expect, it } from 'vitest'
import type { Material, MaterialOrderInput, SelectionInput } from '../api/types.ts'
import { applySelectionPrefill, asOptionOf, contactPhone, emptyMaterialForm, filterMaterials, hasMaterialContent, materialOrderFrom, materialTrades, materialVendorLine, nextFromSameVendor, toMaterialForm, tradeChoices } from './materials.ts'

const tile: Material = {
  id: 1,
  trade: '泥作',
  name: '地磚',
  spec: '冠軍 60x60 霧面灰',
  vendor: '大同建材',
  vendorContact: '林小姐 0912-345-678',
  price: 1800,
  unit: '坪',
  note: '交期兩週',
  photoIds: [7],
  leadDays: 0,
  createdAt: '2026-12-22T00:00:00Z',
  updatedAt: '2026-12-22T00:00:00Z',
}
const wallTile: Material = { ...tile, id: 2, trade: '泥作工程', name: '壁磚', spec: '白', vendor: '' }
const floor: Material = { ...tile, id: 3, trade: '木作', name: '木地板', spec: '橡木', vendor: '林木行' }
const noTrade: Material = { ...tile, id: 4, trade: '', name: '把手' }
const all = [tile, wallTile, floor, noTrade]

describe('library list', () => {
  it('filters by every word and by trade written differently', () => {
    expect(filterMaterials(all, { query: '霧面 大同', trade: '' }).map((m) => m.id)).toEqual([1, 4])
    expect(filterMaterials(all, { query: '', trade: '泥作' }).map((m) => m.id)).toEqual([1, 2])
    expect(filterMaterials(all, { query: '橡木', trade: '泥作' })).toEqual([])
  })

  it('puts the exact name first and keeps the order of the rest', () => {
    const named = (id: number, name: string) => ({ ...tile, id, name })
    const found = filterMaterials([named(1, '霧面地磚'), named(2, '地磚'), named(3, '地磚 60'), named(4, '地磚'), { ...tile, id: 5, name: '填縫', note: '配地磚' }], { query: ' 地磚 ', trade: '' })
    expect(found.map(({ id }) => id)).toEqual([2, 4, 1, 3, 5])
  })

  it('groups the trade chips and offers defaults that are not used yet', () => {
    expect(materialTrades(all)).toEqual([
      { trade: '泥作', count: 2 },
      { trade: '木作', count: 1 },
    ])
    expect(tradeChoices([{ trade: '泥作工程' }]).slice(0, 2)).toEqual(['泥作工程', '木作'])
  })

  it('shows vendor and price only when they are filled', () => {
    expect(materialVendorLine(tile)).toBe('大同建材・NT$ 1,800／坪')
    expect(materialVendorLine({ ...tile, leadDays: 14 })).toBe('大同建材・NT$ 1,800／坪・交期 14 天')
    expect(materialVendorLine({ vendor: '', price: 0, unit: '坪' })).toBe('')
  })
})

describe('material form', () => {
  it('keeps the vendor for the next material and is empty until something new is typed', () => {
    const next = nextFromSameVendor(toMaterialForm(tile))
    expect(next).toEqual({ ...emptyMaterialForm, trade: '泥作', vendor: '大同建材', vendorContact: '林小姐 0912-345-678', unit: '坪' })
    expect(hasMaterialContent(next)).toBe(false)
    expect(hasMaterialContent({ ...next, photoIds: [1] })).toBe(true)
  })

  it('finds a phone number inside the contact text', () => {
    expect(contactPhone('林小姐 0912-345-678')).toBe('0912-345-678')
    expect(contactPhone('(02) 2345-6789 分機 12')).toContain('2345-6789')
    expect(contactPhone('LINE lin123')).toBe('')
  })
})

describe('filling a selection', () => {
  const blank: SelectionInput = { location: '客浴', item: '', spec: '', note: '', trade: '', photoIds: [] }
  const first: SelectionInput = { location: '', item: '地磚', spec: '霧面灰', note: '', trade: '泥作', photoIds: [11, 12] }
  const second: SelectionInput = { location: '', item: '木地板', spec: '橡木', note: '', trade: '木作', photoIds: [21] }

  it('replaces what the previous material filled and keeps the designer’s own photo', () => {
    const once = applySelectionPrefill(blank, first, null)
    expect(once).toEqual({ location: '客浴', item: '地磚', spec: '霧面灰', note: '', trade: '泥作', photoIds: [11, 12] })
    const withOwnPhoto = { ...once, photoIds: [...once.photoIds, 50] }
    expect(applySelectionPrefill(withOwnPhoto, second, first)).toEqual({ location: '客浴', item: '木地板', spec: '橡木', note: '', trade: '木作', photoIds: [50, 21] })
  })

  it('keeps an item name that was typed, so options of one item stay together', () => {
    expect(applySelectionPrefill({ ...blank, item: '浴室地磚' }, first, null).item).toBe('浴室地磚')
  })

  it('puts the material name into the spec when the item is called something else', () => {
    expect(applySelectionPrefill({ ...blank, item: '地板' }, second, null).spec).toBe('木地板 橡木')
    expect(applySelectionPrefill({ ...blank, item: '地板' }, { ...second, spec: '' }, null).spec).toBe('木地板')
    expect(asOptionOf(applySelectionPrefill(blank, second, null), '地磚', second)).toMatchObject({ item: '地磚', spec: '木地板 橡木', trade: '木作' })
  })

  it('keeps a spec the designer rewrote after filling', () => {
    const edited = { ...applySelectionPrefill(blank, second, null), spec: '橡木 自然拼' }
    expect(asOptionOf(edited, '地板', second).spec).toBe('木地板 橡木 自然拼')
  })
})

describe('trade of a filled selection', () => {
  const tileFill: SelectionInput = { location: '', item: '地磚', spec: '霧面灰', note: '', trade: '泥作', photoIds: [] }

  it('keeps the trade the designer picked', () => {
    expect(applySelectionPrefill({ ...tileFill, trade: '石材' }, tileFill, null).trade).toBe('石材')
  })
})

describe('filling a material order', () => {
  const order: MaterialOrderInput = { item: '', vendor: '', note: '40 箱', trade: '', orderedOn: '2026-12-22', expectedOn: '', selectionId: null }

  it('fills item, vendor and trade but never the library note', () => {
    expect(materialOrderFrom(order, tile)).toEqual({ ...order, item: '地磚 冠軍 60x60 霧面灰', vendor: '大同建材', trade: '泥作' })
  })

  it('keeps a typed trade, and the typed vendor when the library has none', () => {
    expect(materialOrderFrom({ ...order, trade: '石材', vendor: '小林' }, { ...tile, vendor: '' })).toMatchObject({ trade: '石材', vendor: '小林' })
  })
})
