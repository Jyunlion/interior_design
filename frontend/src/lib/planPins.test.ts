import { describe, expect, it } from 'vitest'
import type { PlanItem, PlanPin, PlanSpots } from '../api/types.ts'
import { choicesOf, drawingWithMost, entryLabel, itemName, itemPath, kindCounts, marksFor, numbersElsewhere, planEntries, spotLink, unplacedItems, viewersCountingDifferently } from './planPins.ts'

const items: PlanItem[] = [
  { kind: 'outlet', id: 1, space: '客廳', title: '雙插 ×2' },
  { kind: 'outlet', id: 2, space: '廚房', title: '專用迴路 ×1' },
  { kind: 'cabinet', id: 1, space: '玄關', title: '鞋櫃' },
  { kind: 'punch', id: 5, space: '主臥', title: '刮痕', done: true },
  { kind: 'photo', id: 9, space: '', title: '12/3 工地照片' },
]
const pin = (over: Partial<PlanPin>): PlanPin => ({ id: 1, number: 1, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5, ...over })

describe('what a pin points at', () => {
  it('is the item of the same kind and id, or its own note', () => {
    const [outlet, cabinet, note] = planEntries([pin({}), pin({ id: 2, number: 2, kind: 'cabinet' }), pin({ id: 3, number: 3, kind: 'note', itemId: undefined, note: '樑下 238' })], items)
    expect([entryLabel(outlet.pin), itemName(outlet.item)]).toEqual(['1 號 插座', '客廳 雙插 ×2'])
    expect([entryLabel(cabinet.pin), itemName(cabinet.item)]).toEqual(['2 號 櫃體', '玄關 鞋櫃'])
    expect([entryLabel(note.pin), itemName(note.item)]).toEqual(['3 號 備註', '樑下 238'])
  })

  it('is counted by kind for the layers', () => {
    expect(kindCounts([pin({}), pin({ id: 2 }), pin({ id: 3, kind: 'punch' })]).map(({ label, count }) => `${label} ${count}`)).toEqual(['插座 2', '缺失 1'])
  })
})

describe('items without a place', () => {
  const plan = { items, marks: [pin({})], elsewhere: [{ kind: 'cabinet' as const, itemId: 1, groupId: 8, pinId: 4 }] }

  it('leaves out items on another drawing, fixed defects and photos', () => {
    expect(unplacedItems(plan).map(({ title }) => title)).toEqual(['專用迴路 ×1'])
  })

  it('come first when choosing what to place', () => {
    expect(choicesOf(plan, 'outlet').map(({ item, here }) => [item.title, here])).toEqual([['專用迴路 ×1', 0], ['雙插 ×2', 1]])
  })
})

describe('from an item to its place', () => {
  const drawing = (groupId: number, pins: number) => ({ documentId: groupId, groupId, title: '圖', version: 1, pins })
  const spots: PlanSpots = { drawings: [drawing(3, 9), drawing(4, 2)], spots: [{ kind: 'outlet', itemId: 1, groupId: 4, pinId: 77 }], unplaced: 1 }

  it('opens the pin, or the drawing where items of that kind already are', () => {
    expect(spotLink(6, spots, { kind: 'outlet', id: 1 })).toEqual({ to: '/cases/6/drawings/4/pins?pin=77', placed: true })
    expect(spotLink(6, spots, { kind: 'outlet', id: 2 })).toEqual({ to: '/cases/6/drawings/4/pins?item=outlet-2', placed: false })
    expect(spotLink(6, spots, { kind: 'cabinet', id: 1 })).toEqual({ to: '/cases/6/drawings/3/pins?item=cabinet-1', placed: false })
    expect(spotLink(6, { ...spots, drawings: [], spots: [] }, { kind: 'cabinet', id: 1 })).toBeNull()
  })

  it('shows beside a sheet the drawing with most of its pins, or none', () => {
    const drawing = (groupId: number, pins: number) => ({ documentId: groupId, groupId, title: '', version: 1, pins })
    const spot = (kind: 'outlet' | 'punch', groupId: number, pinId: number) => ({ kind, itemId: pinId, groupId, pinId })
    const found = { drawings: [drawing(3, 9), drawing(4, 2)], spots: [spot('outlet', 3, 1), spot('outlet', 4, 2), spot('outlet', 4, 3), spot('punch', 3, 4)] }
    expect([drawingWithMost(found, 'outlet'), drawingWithMost(found, 'punch'), drawingWithMost(found, 'cabinet')]).toEqual([4, 3, undefined])
  })

  it('goes back from the pin to the item', () => {
    expect(itemPath(6, { kind: 'cabinet', id: 2 })).toBe('/cases/6/cabinets?item=2')
    expect(itemPath(6, { kind: 'punch', id: 5 })).toBe('/cases/6?tab=punch#punch-5')
    expect(itemPath(6, { kind: 'note', id: 0 })).toBe('')
  })
})

describe('numbers other people see', () => {
  const marks = [pin({}), pin({ id: 2, number: 2, kind: 'note' }), pin({ id: 3, number: 3 })]
  const client = { pinIds: [1, 3] }
  const viewers = [client, { trade: '水電', pinIds: [1] }]

  it('are named only when they differ from the designer’s', () => {
    expect(marks.map((mark) => numbersElsewhere(mark, viewers))).toEqual(['', '', '業主看到的是 2 號'])
    expect(viewersCountingDifferently(marks, viewers)).toEqual([client])
  })

  it('can be shown as that person sees them', () => {
    expect(marksFor(marks, client).map(({ id, number }) => [id, number])).toEqual([[1, 1], [3, 2]])
    expect(marksFor(marks)).toBe(marks)
  })
})
