import { describe, expect, it } from 'vitest'
import type { DoorInput, Doorway } from '../api/types.ts'
import { blankDoor, doorChanges, doorPending, doorsFromDoorways, doorsNotListed, doorSpecText, doorsTotalText, doorwayGap, doorwaysIn, measuredSize, movedTo, withDoorKind, withOpening } from './doors.ts'
import { doorGaps } from './sheetSummaries.ts'

const door = (space: string, change: Partial<DoorInput> = {}): DoorInput => ({ ...blankDoor(space), widthCm: 90, heightCm: 210, swing: '往內推，鉸鏈在左', ...change })
const doorway = (space: string, widthCm: number, heightCm: number, count = 1): Doorway => ({ space, widthCm, heightCm, count })

describe('doors', () => {
  it('writes the size, the way it opens and what is still open', () => {
    expect(doorSpecText(door('主臥', { quantity: 2, place: '更衣室' }))).toBe('房間門 ×2・更衣室・寬 90 × 高 210 cm・單開，往內推，鉸鏈在左')
    expect(doorSpecText(blankDoor('主浴'))).toBe('浴室門・尺寸未定・單開，開向未定')
    expect(doorSpecText(door('主臥', { heightCm: null, opening: '', swing: '' }))).toBe('房間門・寬 90 × 高未定 cm・開法未定')
    expect(doorsTotalText([door('主浴'), door('主臥', { quantity: 2 }), door('全室', { kind: '業主想加' })])).toBe('共 3 樘：房間門 2、浴室門 1')
  })

  it('changes the opening with the kind, forgets a swing that no longer fits, and carries the finish of the same kind', () => {
    const listed = [door('主浴', { finish: '塑鋼', lock: '浴廁鎖', stopper: '地上門止' }), door('主臥', { finish: '木紋美耐板', lock: '水平鎖' })]
    expect(blankDoor('客浴', undefined, listed)).toMatchObject({ kind: '浴室門', finish: '塑鋼', lock: '浴廁鎖', stopper: '地上門止', swing: '' })
    const bathroom = blankDoor('客浴', undefined, listed)
    expect(withDoorKind(bathroom, '房間門', listed)).toMatchObject({ opening: '單開', finish: '木紋美耐板', lock: '水平鎖', stopper: '' })
    expect(withDoorKind({ ...bathroom, finish: '玻璃' }, '推拉門', listed)).toMatchObject({ opening: '推拉', finish: '玻璃', lock: '' })
    expect(withOpening(door('主臥'), '推拉').swing).toBe('')
    expect(withOpening(door('主臥'), '單開').swing).toBe('往內推，鉸鏈在左')
  })

  it('takes the doorway from the measurements, the next one when the first is used', () => {
    const doorways = doorwaysIn([
      { name: '主臥', openings: [{ kind: 'door', widthCm: 90, heightCm: 210, count: 1 }, { kind: 'window', widthCm: 180, heightCm: 120, count: 1 }, { kind: 'door', widthCm: 80, heightCm: 205, count: 1 }] },
      { name: '次臥', openings: [{ kind: 'door', widthCm: 85, heightCm: 0, count: 1 }] },
      { name: '客廳' },
    ])
    expect(measuredSize(doorways, '主臥', [])).toEqual({ widthCm: 90, heightCm: 210 })
    expect(measuredSize(doorways, '主臥', [door('主臥')])).toEqual({ widthCm: 80, heightCm: 205 })
    expect(measuredSize(doorways, '次臥', [])).toEqual({ widthCm: 85, heightCm: null })
    expect(measuredSize(doorways, '客廳', [])).toEqual({ widthCm: null, heightCm: null })
    expect(movedTo(blankDoor(''), '主臥', doorways, [])).toMatchObject({ space: '主臥', kind: '房間門', widthCm: 90 })
    expect(movedTo(door('主臥', { widthCm: 100 }), '次臥', doorways, [])).toMatchObject({ widthCm: 100, heightCm: 210 })
  })

  it('says when the list and the measurements disagree', () => {
    const doorways = [doorway('主臥', 88, 210)]
    expect(doorwayGap('主臥', [door('主臥')], doorways)).toBe('丈量的門洞是 88 × 210 cm，和這裡寫的 90 × 210 不一樣')
    expect(doorwayGap('主臥', [door('主臥', { widthCm: 88 })], doorways)).toBe('')
    expect(doorwayGap('次臥', [door('次臥')], doorways)).toBe('')
  })

  it('offers the measured interior doors that are not listed yet', () => {
    const doorways = [doorway('主臥', 90, 210), doorway('客浴', 75, 210), doorway('玄關', 105, 230), doorway('次臥', 90, 210, 2), doorway('書房', 0, 210), doorway('廚房', 160, 210)]
    expect(doorsFromDoorways(doorways, [door('主臥')]).map((each) => [each.space, each.kind, each.widthCm, each.quantity])).toEqual([['客浴', '浴室門', 75, 1], ['次臥', '房間門', 90, 2], ['書房', '房間門', null, 1], ['廚房', '推拉門', 160, 1]])
  })

  it('leaves out doors that are already listed', () => {
    expect(doorsNotListed([door('主臥', { place: '更衣室' })], [door('主臥', { place: '更衣室', widthCm: 70 }), door('主臥')]).map(({ place }) => place)).toEqual([''])
  })

  it('says what changed between versions in plain words', () => {
    const before = [{ ...door('主臥'), id: 1 }, { ...door('主浴', { kind: '浴室門' }), id: 2 }]
    const after = [{ ...before[0], widthCm: 95, swing: '往外拉，鉸鏈在左', lock: '水平鎖' }, { ...door('書房', { kind: '穀倉門', opening: '推拉', swing: '往左開' }), id: 3 }]
    expect(doorChanges(before, after)).toEqual([
      '「主臥：房間門」門洞 寬 90 × 高 210 cm 改成 寬 95 × 高 210 cm，開法「單開，往內推，鉸鏈在左」改成「單開，往外拉，鉸鏈在左」，鎖填了 水平鎖',
      '新增「書房：穀倉門 ×1」',
      '拿掉「主浴：浴室門 ×1」',
    ])
  })

  it('points out what is not settled yet', () => {
    const doors = [door('主臥', { widthCm: null }), door('次臥', { swing: '' }), door('書房', { finish: '玻璃', lock: '不裝鎖' }), door('全室', { kind: '業主想加' })].map((line, index) => ({ ...line, id: index + 1 }))
    expect(doorGaps(doors).map(({ text }) => text)).toEqual(['1 項業主想加的還沒填規格', '1 項門洞尺寸未定', '1 項開向未定', '2 項材質未定', '2 項門鎖未定'])
    expect(doors.map(doorPending)).toEqual([true, true, false, true])
  })
})
