import { describe, expect, it } from 'vitest'
import type { DraftItem } from './items.ts'
import { applyChanges, applyPlans, type ListCount, plansFor, soleRoom } from './listQuote.ts'
import { outletQuote } from './outletQuote.ts'

const inRooms = (...spaces: { space: string; count: number }[]): ListCount => ({ kind: '網路', unit: '處', count: spaces.reduce((sum, { count }) => sum + count, 0), spaces })

const added = (count: ListCount): DraftItem[] => applyPlans(outletQuote, [], plansFor(outletQuote, [count], {}, [], []))

describe('soleRoom', () => {
  it('needs every part of the line in one real room', () => {
    expect(soleRoom(inRooms({ space: '客廳', count: 2 }))).toBe('客廳')
    expect(soleRoom({ spaces: [{ space: '主臥衣櫃', room: '主臥', count: 240 }, { space: '主臥床頭櫃', room: '主臥', count: 60 }] })).toBe('主臥')
    expect(soleRoom(inRooms({ space: '客廳', count: 2 }, { space: '主臥', count: 3 }))).toBe('')
    expect(soleRoom(inRooms({ space: '全室', count: 2 }))).toBe('')
  })
})

describe('the room of a line counted from a list', () => {
  it('comes along when the whole line is in one room', () => {
    expect(added(inRooms({ space: '客廳', count: 2 }))[0].space).toBe('客廳')
    expect(added(inRooms({ space: '客廳', count: 2 }, { space: '主臥', count: 3 }))[0].space ?? '').toBe('')
  })

  it('follows the list, unless the designer placed the line somewhere else', () => {
    const [line] = added(inRooms({ space: '客廳', count: 2 }))
    const change = { key: line.key, kind: '網路', unit: '處', before: 2, now: 5, quoted: '2', next: '5', detail: '客廳 2 處、主臥 3 處', room: '', detailOnly: false }
    expect(applyChanges(outletQuote, [line], [change])[0].space).toBe('')
    expect(applyChanges(outletQuote, [{ ...line, space: '書房' }], [change])[0].space).toBe('書房')
  })
})
