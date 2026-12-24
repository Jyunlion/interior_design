import { describe, expect, it } from 'vitest'
import { drawing } from '../test/drawings.ts'
import { groupDocuments } from './documents.ts'
import { needsFilter, sheetGroups, sheetKind } from './drawingGroups.ts'

describe('sheetKind', () => {
  it.each([
    ['平面配置圖', 'plan'],
    ['天花板圖', 'plan'],
    ['拆除圖', 'plan'],
    ['電視牆立面圖', 'elevation'],
    ['系統櫃大樣', 'elevation'],
    ['插座配置圖', 'electric'],
    ['天花燈具圖', 'electric'],
    ['客廳 3D 透視', 'render'],
    ['主臥模擬圖', 'render'],
    ['A-01', 'other'],
  ])('files %s under %s', (title, kind) => {
    expect(sheetKind({ title })).toBe(kind)
  })

  it('falls back to the trades when the name says nothing', () => {
    expect(sheetKind({ title: 'A-07', trades: ['水電'] })).toBe('electric')
    expect(sheetKind({ title: 'A-08', trades: ['木作'] })).toBe('elevation')
  })
})

describe('sheetGroups', () => {
  it('counts numbers inside names as numbers and leaves contracts out', () => {
    const groups = groupDocuments([drawing(1, '立面圖 10'), drawing(2, '立面圖 2'), drawing(3, '平面圖'), drawing(4, '合約', { category: 'contract' })])
    expect(sheetGroups(groups).map(({ label, sheets }) => [label, sheets.map(({ latest }) => latest.title)])).toEqual([
      ['平面', ['平面圖']],
      ['立面', ['立面圖 2', '立面圖 10']],
    ])
  })

  it('needs no filter when everything is of one kind', () => {
    const planned = (count: number, title: string) => sheetGroups(groupDocuments(Array.from({ length: count }, (_, index) => drawing(index + 1, index === 0 ? title : `平面圖 ${index}`))))
    expect(needsFilter(planned(12, '平面圖'))).toBe(false)
    expect(needsFilter(planned(8, '立面圖'))).toBe(false)
    expect(needsFilter(planned(9, '立面圖'))).toBe(true)
  })
})
