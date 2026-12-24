import { describe, expect, it } from 'vitest'
import type { CrewPriceLine, CrewPriceMaterial } from '../api/types.ts'
import { changedMaterials, matchingMaterial, materialsForTrade, updatedLines } from './crewPriceMaterials.ts'

const material = (selectionId: number, location: string, item: string, fields: Partial<CrewPriceMaterial> = {}): CrewPriceMaterial => ({
  selectionId, location, item, trade: '泥作', text: `${item}：款式${selectionId}`, confirmedAt: '2026-12-10T00:00:00Z', replacedIds: [], ...fields,
})
const line = (id: number, name: string, space: string, fields: Partial<CrewPriceLine> = {}): CrewPriceLine => ({ id, name, spec: '', space, unit: '坪', quantityMilli: 10_000, askedUnit: '坪', askedQuantityMilli: 10_000, ...fields })

describe('finding the material of a line', () => {
  const chosen = [material(1, '主浴', '地磚'), material(2, '主浴', '壁磚'), material(3, '客浴', '客浴地磚'), material(4, '', '門檻')]
  it.each([
    ['the same place and part of the name', '地磚鋪貼', '主浴', 1],
    ['the place written in the line', '主浴壁磚', '主浴', 2],
    ['the place written in the selection', '地磚', '客浴', 3],
    ['another place', '地磚鋪貼', '廚房', null],
    ['no place on the selection, same name', '門檻', '主浴', 4],
    ['no place on the selection, only similar', '門檻施作', '主浴', null],
    ['two materials fit', '地磚壁磚', '主浴', null],
    ['nothing alike', '防水', '主浴', null],
  ])('%s', (_name, name, space, want) => {
    expect(matchingMaterial({ name, space }, chosen)?.selectionId ?? null).toBe(want)
  })

  it('offers the trade and materials without a trade', () => {
    const all = [material(1, '', '地磚', { trade: '泥作工程' }), material(2, '', '木皮', { trade: '木作' }), material(3, '', '五金', { trade: '' })]
    expect(materialsForTrade(all, '泥作').map(({ selectionId }) => selectionId)).toEqual([1, 3])
    expect(materialsForTrade(undefined, '泥作')).toEqual([])
  })
})

describe('materials changed since asking', () => {
  const createdAt = '2026-12-15T00:00:00Z'
  const asked = (...lines: CrewPriceLine[]) => ({ trade: '泥作', createdAt, lines })
  const carried = line(1, '地磚鋪貼', '主浴', { selectionId: 1, material: '地磚：款式1', askedMaterial: '地磚：款式1' })

  it('says nothing while the choice stands', () => {
    expect(changedMaterials(asked(carried), [material(1, '主浴', '地磚')])).toEqual([])
  })

  it('follows the place to the new choice, or to none while the client chooses again', () => {
    expect(changedMaterials(asked(carried), [material(9, '主浴', '地磚', { replacedIds: [1] })])).toEqual([{ line: carried, selectionId: 9, before: '地磚：款式1', after: '地磚：款式9' }])
    expect(changedMaterials(asked(carried), [])).toEqual([{ line: carried, selectionId: 0, before: '地磚：款式1', after: '' }])
  })

  it('offers a choice made after asking but not one the designer left out', () => {
    const bare = line(2, '壁磚', '主浴')
    expect(changedMaterials(asked(bare), [material(5, '主浴', '壁磚')])).toEqual([])
    expect(changedMaterials(asked(bare), [material(5, '主浴', '壁磚', { confirmedAt: '2026-12-16T00:00:00Z' })])).toEqual([{ line: bare, selectionId: 5, before: '', after: '壁磚：款式5' }])
    expect(changedMaterials(asked(bare), [material(5, '主浴', '壁磚', { confirmedAt: '2026-12-16T00:00:00Z', trade: '木作' })])).toEqual([])
  })

  it('sends quantities and materials together', () => {
    const lines = [carried, line(2, '壁磚', '主浴'), line(3, '防水', '主浴')]
    const updates = updatedLines(asked(...lines), [{ id: 1, unit: '坪', quantityMilli: 12_000, selectionId: null }, { id: 3, unit: '式', quantityMilli: 1000, selectionId: null }], [{ line: carried, selectionId: 9, before: '', after: '' }, { line: lines[1], selectionId: 5, before: '', after: '' }])
    expect(updates).toEqual([
      { id: 1, unit: '坪', quantityMilli: 12_000, selectionId: 9 },
      { id: 2, unit: '坪', quantityMilli: 10_000, selectionId: 5 },
      { id: 3, unit: '式', quantityMilli: 1000, selectionId: null },
    ])
  })
})
