import { describe, expect, it } from 'vitest'
import type { Selection, ShowroomTrip } from '../api/types.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { seenText, specMissing, specOnTag } from './shopTag.ts'
import { type CandidateDraft, candidateToSend, leftText, orderedText, ownRow, planRows, readPrice, showroomMessage, tripCandidates, tripOf, tripTitle, walkGroups, walkItems } from './showroom.ts'

const selection = (value: Partial<Selection>) => ({ id: 1, location: '客浴', item: '壁磚', spec: 'KT-1', status: 'draft', photoIds: [], createdAt: '2026-12-26T03:00:00Z', priceDelta: 0, ...value }) as Selection
const trip: ShowroomTrip = {
  day: '2026-12-26',
  stops: ['冠軍', '大地'],
  items: [
    { location: '客浴', item: '壁磚', stop: '冠軍' },
    { location: '主臥', item: '木地板', stop: '大地' },
    { location: '客廳', item: '檯面', stop: '' },
  ],
}
const typed: CandidateDraft = { location: '主臥', item: '木地板', spec: '', vendor: '大地', price: '4,200', unit: '坪', photoIds: [], chosen: false, shot: 'a' }
const draft = (value: CandidateDraft) => ({ id: value.shot, kind: 'candidate', caseId: 1, value }) as unknown as QuickDraft
const decided = selection({ id: 9, location: '主臥', item: '木地板', status: 'confirmed', spec: 'OAK' })

describe('排這趟', () => {
  it('還沒選好的先勾，定了的不勾', () => {
    const rows = planRows({ selections: [selection({}), decided], trip: null, day: trip.day })
    expect(rows.map(({ title, picked }) => [title, picked])).toEqual([
      ['客浴・壁磚', true],
      ['主臥・木地板', false],
    ])
  })

  it('改這趟時照上次排的，過了那天就重新排', () => {
    const only = { ...trip, items: [{ location: '陽台', item: '地磚', stop: '大地' }] }
    expect(planRows({ selections: [selection({})], trip: only, day: trip.day }).map(({ title, picked, stop }) => [title, picked, stop])).toEqual([
      ['客浴・壁磚', false, ''],
      ['陽台・地磚', true, '大地'],
    ])
    expect(planRows({ selections: [selection({})], trip: only, day: '2026-12-27' }).map(({ title, picked }) => [title, picked])).toEqual([['客浴・壁磚', true]])
  })

  it('不去的那家，項目改成每家都看', () => {
    const row = { ...ownRow({ location: '', item: '燈具', stop: '大地' }) }
    expect(tripOf(trip.day, ['冠軍'], [row, { ...row, picked: false }]).items).toEqual([{ location: '', item: '燈具', stop: '' }])
  })

  it('標題照日子說', () => {
    expect([tripTitle(trip, '2026-12-26'), tripTitle(trip, '2026-12-25'), tripTitle(trip, '2026-12-27')]).toEqual(['今天去挑', '12/26（六）去挑', '12/26（六）去挑的'])
  })
})

describe('逛的時候', () => {
  it('還差哪幾項：手機上還沒存進去的也算有候選，正在拍的那張不算', () => {
    const items = walkItems(trip, [selection({})], [draft(typed)])
    expect(items.map(({ state }) => state)).toEqual(['comparing', 'comparing', 'unseen'])
    expect(leftText(items)).toBe('還差 3 項：1 項還沒看到喜歡的，2 項有候選還沒定')
    expect(walkItems(trip, [], [draft(typed)], 'a')[1].state).toBe('unseen')
  })

  it('定了的算定了，手機上說就這個的也算', () => {
    expect(walkItems(trip, [decided], [])[1]).toMatchObject({ state: 'decided', chosen: { id: 9 } })
    const items = walkItems({ ...trip, items: [trip.items[1]] }, [], [draft({ ...typed, chosen: true })])
    expect(leftText(items)).toBe('都定了，可以走了')
  })

  it('依店家照去的順序排，依空間照清單排', () => {
    const items = walkItems(trip, [decided], [])
    expect(walkGroups(trip, items, 'stop').map(({ name, left }) => [name, left])).toEqual([
      ['冠軍', 1],
      ['大地', 0],
      ['每家都看', 1],
    ])
    expect(walkGroups(trip, items, 'space').map(({ name }) => name)).toEqual(['客浴', '主臥', '客廳'])
  })

  it('傳給業主只列有候選的，不帶店家和標價', () => {
    const items = walkItems(trip, [selection({ seenAtShop: { vendor: '冠軍', price: 320, unit: '片' } }), selection({ id: 2 })], [])
    const text = showroomMessage({ caseName: '林宅', clientName: '林小姐' }, items)
    expect(text).toContain('・客浴・壁磚 2 款')
    expect(text).not.toMatch(/木地板|320|冠軍/)
  })

  it('只傳這趟拍到新候選的，沒寫價差的另外提醒', () => {
    const before = '2026-12-25T15:59:00Z'
    const items = walkItems(trip, [selection({ createdAt: before }), selection({ id: 2, priceDelta: null }), selection({ id: 3, location: '客廳', item: '檯面', createdAt: before })], [])
    const names = (list: { title: string }[]) => list.map(({ title }) => title)
    const { sent, leftOut, unpriced } = tripCandidates(items, trip, '2026-12-27')
    expect([sent, leftOut, unpriced].map(names)).toEqual([['客浴・壁磚'], ['客廳・檯面'], ['客浴・壁磚']])
    expect(sent[0].options).toHaveLength(2)
    expect(names(tripCandidates(items, { ...trip, day: '2026-12-27' }, '2026-12-26').sent)).toEqual(['客浴・壁磚'])
  })

  it('已經訂料的寫清楚是哪一款', () => {
    const old = selection({ id: 8, spec: 'ASH', location: '主臥', item: '木地板', status: 'confirmed', confirmedAt: '2026-12-20T03:00:00Z' })
    const now = { ...decided, confirmedAt: '2026-12-26T03:00:00Z' }
    const text = (selections: Selection[], selectionId: number, arrived = false) => orderedText(walkItems(trip, selections, [], '', [{ selectionId, orderedFrom: '大地', arrived }])[1])
    expect(text([old, now], 9)).toBe('這款已經訂料了（大地），業主想換要先問廠商')
    expect(text([old, now], 8)).toBe('業主改選前的「ASH」已經訂料了（大地），要跟廠商改單')
    expect(text([old, selection({ id: 10, location: '主臥', item: '木地板' })], 8, true)).toBe('原本的「ASH」已經到貨了（大地），換之前先問廠商')
    expect(orderedText(walkItems(trip, [now], [], '', [{ selectionId: 9 }])[1])).toBe('這款已經訂料了，業主想換要先問廠商')
    expect(text([now], 99)).toBe('')
  })
})

describe('標籤', () => {
  it('價格可以空白，看不懂就說', () => {
    expect([readPrice(''), readPrice('4,200'), readPrice('四百')]).toEqual([0, 4200, null])
    expect(candidateToSend(typed)).toEqual({ location: '主臥', item: '木地板', spec: '', vendor: '大地', price: 4200, unit: '坪', photoIds: [], chosen: false })
  })

  it('標價寫成價格／單位・店家，沒型號認得出來', () => {
    expect(seenText({ vendor: '大地', price: 4200, unit: '坪' })).toBe('NT$ 4,200／坪・大地')
    expect(seenText({ vendor: '大地', price: 0, unit: '坪' })).toBe('大地')
    expect([specMissing({ spec: specOnTag }), specMissing({ spec: 'KT-1' })]).toEqual([true, false])
  })
})
