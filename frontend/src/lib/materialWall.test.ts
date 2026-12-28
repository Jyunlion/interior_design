import { afterEach, describe, expect, it } from 'vitest'
import type { MaterialOrder, Selection } from '../api/types.ts'
import { groupPlaces, leadTimeText, materialPlaces, photographable, placeOfSelection, rememberedGrouping, rememberGrouping } from './materialWall.ts'

function selection(id: number, location: string, item: string, more: Partial<Selection> = {}): Selection {
  return { id, caseId: 1, location, item, spec: `規格${id}`, note: '', trade: '', photoIds: [], status: 'draft', confirmedAt: null, confirmedBy: '', createdAt: '', ...more }
}

const settled = { status: 'confirmed', confirmedAt: '2026-12-10T00:00:00Z' } as const
const order = (id: number, selectionId: number, arrivedOn = '') => ({ id, selectionId, arrivedOn }) as MaterialOrder

describe('materialPlaces', () => {
  it('names one state for each item, following its orders once it is decided', () => {
    const list = [selection(5, '玄關', '吊燈', settled), selection(1, '客廳', '地板'), selection(2, '客廳', '地板'), selection(3, '客廳', '油漆', settled), selection(4, '玄關', '地磚', settled)]
    const places = materialPlaces(list, [order(1, 4, '2026-12-12'), order(2, 5, '2026-12-12'), order(3, 5)])
    expect(places.map(({ title, state, current }) => [title, state, current.length])).toEqual([
      ['客廳・地板', 'choosing', 2],
      ['客廳・油漆', 'decided', 1],
      ['玄關・地磚', 'arrived', 1],
      ['玄關・吊燈', 'ordered', 1],
    ])
  })

  it('keeps the order of the decided one while the client wants another', () => {
    const [place] = materialPlaces([selection(1, '客廳', '地板', settled), selection(2, '客廳', '地板')], [order(1, 1)])
    expect([place.state, place.current[0].id, place.changes[0].id, place.orders.length]).toEqual(['changing', 1, 2, 1])
    expect(placeOfSelection([place], 2)).toBe(place)
    expect(groupPlaces([place], 'space')[0].decided).toBe(0)
  })

  it('finds an item from any of its options, the earlier ones too', () => {
    const places = materialPlaces([selection(1, '客廳', '地板', settled), selection(2, '客廳', '地板', { status: 'declined' })], [])
    expect(placeOfSelection(places, 2)).toBe(places[0])
    expect(places[0].earlier.map(({ id }) => id)).toEqual([2])
    expect(placeOfSelection(places, 9)).toBeUndefined()
  })

  it('groups by space or trade and puts the unnamed last', () => {
    const places = materialPlaces([selection(1, '', '踢腳板'), selection(2, '客廳', '地板', { ...settled, trade: '木作' }), selection(3, '主浴', '地磚')], [])
    const names = (by: 'space' | 'trade') => groupPlaces(places, by).map((group) => [group.name, group.decided, group.places.length])
    expect(names('space')).toEqual([['客廳', 1, 1], ['主浴', 0, 1], ['沒寫位置', 0, 1]])
    expect(names('trade')).toEqual([['木作', 1, 1], ['沒設工種', 0, 2]])
  })

  it('offers a photo in one tap only where it can go to one open option', () => {
    const [bare, two, locked, shown] = materialPlaces(
      [selection(1, '', '甲'), selection(2, '', '乙'), selection(3, '', '乙'), selection(4, '', '丙', settled), selection(5, '', '丁', { photoIds: [9] })],
      [],
    ).map(photographable)
    expect([bare?.id, two, locked, shown]).toEqual([1, undefined, undefined, undefined])
  })

  it('tells stock apart from a lead time nobody filled in', () => {
    expect([leadTimeText(undefined), leadTimeText(0), leadTimeText(14)]).toEqual(['', '現貨', '交期 14 天'])
  })
})

describe('grouping memory', () => {
  afterEach(() => localStorage.removeItem('selectionsWallBy'))

  it('goes by space until another grouping was picked', () => {
    expect(rememberedGrouping()).toBe('space')
    rememberGrouping('trade')
    expect(rememberedGrouping()).toBe('trade')
  })
})
