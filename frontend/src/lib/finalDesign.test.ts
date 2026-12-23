import { describe, expect, it } from 'vitest'
import type { FinalDesign, OpenFinalItem } from '../api/types.ts'
import { finalDesignMessage, finalHeadline, finalRow, gapScreen, groupByCrew, neededText, recordText } from './finalDesign.ts'

const today = '2026-12-23'
const electrician = { assignmentId: 3, trade: '水電', startsOn: '2026-12-26' }
const outlets: OpenFinalItem = { kind: 'outlets', crew: electrician }
const curtains: OpenFinalItem = { kind: 'selections', names: ['客廳 窗簾'], crew: null }
const signed = { at: '2026-12-20T02:00:00Z', by: '林小姐' }
const quote = { kind: 'quote' as const, records: [{ id: 5, title: '報價單', version: 2, ...signed }] }
const cabinets = { kind: 'cabinets' as const, records: [{ id: 0, title: '', version: 1, ...signed }] }
const tiles = { kind: 'selections' as const, records: [{ id: 8, title: '主浴 壁磚', detail: '米白', ...signed }, { id: 9, title: '主浴 地磚', detail: '灰', ...signed }] }
const design = (change: Partial<FinalDesign>): FinalDesign => ({ open: [], unsigned: [], settled: [], absent: [], ...change })

describe('final design overview', () => {
  it('says how many things are open and never calls a case with unsigned drawings all settled', () => {
    expect(finalHeadline(design({ open: [outlets, curtains], settled: [quote] }))).toBe('還有 2 件沒定')
    expect(finalHeadline(design({ settled: [quote] }))).toBe('都定案了')
    expect(finalHeadline(design({ settled: [quote], unsigned: [{ id: 1, title: '平面圖 第 1 版' }] }))).toBe('請業主確認的都定了')
    expect(finalHeadline(design({}))).toBe('還沒有要定案的內容')
  })

  it('keeps the lists it replaced findable by name from the case row', () => {
    expect(finalRow(design({ absent: ['outlets', 'cabinets', 'needs', 'sizes'] }), today)).toEqual({ title: '定案總覽', detail: '還沒列開關插座表、櫃體表，還沒問家電尺寸' })
    expect(finalRow(design({ absent: ['sizes'] }), today).detail).toBe('還沒問家電尺寸')
    expect(finalRow(design({ open: [outlets], absent: ['cabinets'] }), today)).toEqual({ title: '定案總覽：還有 1 件沒定', detail: '最早要用到的是水電 12/26（六）進場；還沒列櫃體表' })
    expect(finalRow(design({ settled: [quote, cabinets] }), today)).toEqual({ title: '定案總覽：都定案了', detail: '已定案：報價單、櫃體表' })
  })

  it('groups consecutive items by the crew that needs them', () => {
    expect(groupByCrew([outlets, { kind: 'quote', id: 5, crew: electrician }, curtains]).map(({ items }) => items.length)).toEqual([2, 1])
    expect(neededText({ ...electrician, startsOn: '2026-12-22' }, today)).toBe('水電 12/22（二）已進場')
    expect(neededText(null, today)).toBe('還沒排到要用的工班')
  })

  it.each([
    [{ kind: 'quote' as const, id: 5 }, '/quotes/5'],
    [{ kind: 'change_order' as const, id: 6 }, '/change-orders/6'],
    [{ kind: 'outlets_review' as const }, '/cases/1/outlets?from=schedule&via=final'],
    [{ kind: 'drawing' as const, id: 4 }, '/cases/1?tab=documents'],
    [{ kind: 'selection_price' as const }, '/cases/1?tab=selections'],
  ])('opens the right screen for %o', (gap, path) => {
    expect(gapScreen(1, gap, 'schedule')).toBe(path)
  })

  it('names who confirmed what and when', () => {
    expect(recordText('quote', quote.records[0])).toEqual({ title: '報價單 第 2 版', note: '林小姐 12/20 確認' })
    expect(recordText('sizes', { id: 1, title: '冰箱', detail: '70×70×180 cm', at: signed.at, by: 'client' })).toEqual({ title: '冰箱', note: '70×70×180 cm・業主 12/20 填寫' })
  })

  it('writes a LINE text that lists only what the client page shows', () => {
    const text = finalDesignMessage({ name: '林宅', clientName: '林小姐' }, design({ open: [outlets], settled: [quote, tiles, cabinets] }), 'https://a.test/s/tok/final')
    expect(text).toContain('「林宅」目前定案的內容整理好了：選材 2 項、櫃體表 第 1 版。')
    expect(text).toContain('還沒定的，等您確認後也會出現在同一頁。\nhttps://a.test/s/tok/final')
    expect(finalDesignMessage({ name: '林宅', clientName: '' }, design({ settled: [tiles] }), 'x')).not.toContain('還沒定')
  })
})
