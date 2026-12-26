import { describe, expect, it } from 'vitest'
import type { Measurement, PastQuoteItem } from '../api/types.ts'
import { areaNote, convertPast, growsWithArea, loadedPast, pastSummary } from './pastQuote.ts'

function line(name: string, unit: string, quantity: number, extra: Partial<PastQuoteItem> = {}): PastQuoteItem {
  return { trade: '木作', name, unit, quantityMilli: quantity * 1000, unitPrice: 1000, brandModel: '', note: '', ...extra }
}

function convert(items: PastQuoteItem[], from: number, to: number, spaces: Measurement[] = []) {
  return convertPast(loadedPast({ areaPing: from, quotedAt: '2026-11-01T00:00:00Z', items }), to, spaces)
}

function quantities(...args: Parameters<typeof convert>) {
  return convert(...args).map(({ item, convertedBy }) => `${item.quantity} ${convertedBy ?? '-'}`)
}

const living = { name: '客廳', lengthCm: 1000, widthCm: 900, heightCm: 260, note: '', openings: [] } as unknown as Measurement

describe('growsWithArea', () => {
  it.each(['坪', 'm²', 'M2', '㎡', '才', '尺', '公尺', ' 坪 '])('scales %s', (unit) => expect(growsWithArea(unit)).toBe(true))
  it.each(['式', '組', '座', '樘', '台', '盞', '處', '片', '車', '', '不知道'])('leaves %s alone', (unit) => expect(growsWithArea(unit)).toBe(false))
})

describe('convertPast', () => {
  it('scales by area to one decimal and leaves counted units alone', () => {
    expect(quantities([line('木地板', '坪', 20), line('衣櫃', '尺', 9), line('大門', '樘', 1)], 28, 35)).toEqual(['25 area', '11.3 area', '1 -'])
  })

  it('never rounds a small quantity down to nothing', () => {
    expect(quantities([line('木地板', '坪', 0.1)], 100, 10)).toEqual(['0.1 -'])
  })

  it.each([[0, 35], [28, 0], [30, 30]])('keeps the quantities going from %d to %d ping', (from, to) => {
    expect(quantities([line('木地板', '坪', 20)], from, to)).toEqual(['20 -'])
  })

  it('prefers what was measured when the item says what to measure', () => {
    expect(quantities([line('地坪磁磚鋪設', '坪', 25), line('造型層架', '坪', 25)], 28, 30, [living])).toEqual(['27.2 measured', '26.8 area'])
  })

  it('does not take the whole home for one room, a part of the walls, or a home that is half measured', () => {
    expect(quantities([line('地坪磁磚鋪設', '坪', 25, { oneSpace: true })], 28, 30, [living])).toEqual(['26.8 area'])
    expect(quantities([line('主牆壁面跳色', '坪', 3)], 28, 30, [living])).toEqual(['3.2 area'])
    expect(quantities([line('地坪磁磚鋪設', '坪', 80)], 80, 90, [living])).toEqual(['90 area'])
    expect(quantities([line('壁面乳膠漆', '坪', 28)], 28, 30, [{ ...living, heightCm: 0 }])).toEqual(['30 area'])
  })
})

it('sums up what changed, without the rows put back', () => {
  const lines = convert([line('木地板', '坪', 20, { oldUnitPrice: 900 }), line('線板', '尺', 9), line('大門', '樘', 1)], 28, 35)
  expect(pastSummary(lines, [])).toBe('2 項照坪數換算、1 項照舊案數量、1 項換成項目庫較新的單價')
  expect(pastSummary(lines, [lines[1].old.key])).toBe('1 項照坪數換算、2 項照舊案數量、1 項換成項目庫較新的單價')
})

it('says why nothing was converted', () => {
  expect(areaNote(28, 0)).toBe('這個案子還沒填坪數，數量先照舊案的 28 坪，沒有換算。')
  expect(areaNote(0, 30)).toBe('舊案沒填坪數，沒辦法照坪數換算。')
  expect(areaNote(28, 30)).toBe('')
})
