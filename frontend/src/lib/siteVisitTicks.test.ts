import { afterEach, describe, expect, it } from 'vitest'
import { casesTickedOn, loadTicks, saveTicks } from './siteVisitTicks.ts'

describe('到場清單的勾', () => {
  afterEach(() => localStorage.clear())

  it('只算當天，還沒送出的待辦留到隔天', () => {
    saveTicks(7, '2026-12-23', { 'look:1:0': true, 'todo:6': true })
    expect(loadTicks(7, '2026-12-23')).toEqual({ 'look:1:0': true, 'todo:6': true })
    expect(loadTicks(7, '2026-12-24')).toEqual({ 'todo:6': true })
    expect(loadTicks(8, '2026-12-23')).toEqual({})
  })

  it('壞掉的內容當作沒勾，全部取消就不留東西', () => {
    localStorage.setItem('siteVisitTicks:7', '{"day":"2026-12-23","ticks":{"look:1:0":"yes"}}')
    expect(loadTicks(7, '2026-12-23')).toEqual({})
    saveTicks(7, '2026-12-23', {})
    expect(localStorage.length).toBe(0)
  })

  it('找得到當天勾過的案子，昨天勾的不算', () => {
    saveTicks(12, '2026-12-23', { 'look:1:0': true })
    saveTicks(7, '2026-12-23', { 'look:1:0': true })
    saveTicks(8, '2026-12-22', { 'look:1:0': true })
    localStorage.setItem('other', '1')
    expect(casesTickedOn('2026-12-23')).toEqual([7, 12])
  })
})
