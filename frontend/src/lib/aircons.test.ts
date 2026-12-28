import { describe, expect, it } from 'vitest'
import type { AirconInput } from '../api/types.ts'
import { airconChanges, airconListed, airconMissing, airconPending, airconSpecText, airconsTotalText, blankAircon, movedAircon, withAirconKind } from './aircons.ts'
import { airconGaps } from './sheetSummaries.ts'

const aircon = (space: string, change: Partial<AirconInput> = {}): AirconInput => ({ ...blankAircon(space), place: '床尾上方', coolingW: 3600, outdoor: '後陽台', drain: '自然排水', ...change })

describe('aircons', () => {
  it('writes the size, both positions, the drain and the power, and what is still open', () => {
    expect(airconSpecText(aircon('主臥', { quantity: 2 }))).toBe('壁掛式 ×2・床尾上方・3.6 kW・室外機在後陽台・自然排水・220V 專用迴路')
    expect(airconSpecText(blankAircon('主臥'))).toBe('壁掛式・大小未定・室外機位置未定・排水未定・220V 專用迴路')
    expect(airconsTotalText([aircon('主臥', { quantity: 2 }), aircon('客廳', { kind: '吊隱式' }), aircon('全室', { kind: '業主想加' })])).toBe('共 3 台：壁掛式 2、吊隱式 1')
  })

  it('does not ask a window unit for an outdoor unit or a drain', () => {
    const windowUnit = withAirconKind(aircon('書房'), '窗型')
    expect(windowUnit).toMatchObject({ outdoor: '', drain: '' })
    expect(airconMissing(windowUnit)).toEqual([])
    expect(airconSpecText(windowUnit)).toBe('窗型・床尾上方・3.6 kW・220V 專用迴路')
    expect(airconMissing(aircon('書房', { coolingW: null, place: '', outdoor: '', drain: '', power: '' }))).toEqual(['大小', '室內機位置', '室外機位置', '排水', '電源'])
  })

  it('carries over what is usually the same, but never the size or the position', () => {
    const listed = [aircon('客廳', { kind: '吊隱式', drain: '排水器抽水', topFloor: true, westSun: true, note: '留維修孔' })]
    expect(blankAircon('主臥', listed)).toMatchObject({ kind: '吊隱式', outdoor: '後陽台', drain: '排水器抽水', topFloor: true, westSun: false, coolingW: null, place: '', note: '' })
    expect(movedAircon(blankAircon('主臥', listed), '客廳', listed)).toMatchObject({ space: '客廳', westSun: true })
    expect(movedAircon({ ...blankAircon('主臥', listed), westSun: true }, '書房', listed).westSun).toBe(true)
  })

  it('takes the same kind at the same spot in a room as the same unit', () => {
    expect(airconListed([aircon('主臥')], aircon('主臥', { coolingW: 2800 }))).toBe(true)
    expect(airconListed([aircon('主臥')], aircon('主臥', { place: '窗戶上方' }))).toBe(false)
  })

  it('says what changed between versions in plain words', () => {
    const before = [{ ...aircon('主臥'), id: 1 }, { ...aircon('書房', { kind: '窗型' }), id: 2 }]
    const after = [{ ...before[0], coolingW: 4100, drain: '排水器抽水', westSun: true, note: '留維修孔' }, { ...aircon('客廳', { kind: '吊隱式', place: '' }), id: 3 }]
    expect(airconChanges(before, after)).toEqual([
      '「主臥：壁掛式（床尾上方）」大小 3.6 kW 改成 4.1 kW，排水 自然排水 改成 排水器抽水，條件填了 西曬，備註改成「留維修孔」',
      '新增「客廳：吊隱式 ×1」',
      '拿掉「書房：窗型（床尾上方） ×1」',
    ])
  })

  it('points out what is not settled yet', () => {
    const lines = [aircon('主臥', { coolingW: null }), aircon('次臥', { drain: '', power: '' }), aircon('書房'), aircon('全室', { kind: '業主想加' })].map((line, index) => ({ ...line, id: index + 1 }))
    expect(airconGaps(lines).map(({ text }) => text)).toEqual(['1 項業主想加的還沒填規格', '1 項大小未定', '1 項排水未定', '1 項電源未定'])
    expect(lines.map(airconPending)).toEqual([true, true, false, true])
  })
})
