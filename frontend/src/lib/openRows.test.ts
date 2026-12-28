import { describe, expect, it } from 'vitest'
import type { AirconInput, CabinetInput, DoorInput, LightInput, OutletInput } from '../api/types.ts'
import { airconMissing } from './aircons.ts'
import { cabinetMissing } from './cabinets.ts'
import { doorMissing } from './doors.ts'
import { lightMissing } from './lights.ts'
import { openListMessage } from './openListMessage.ts'
import { openRowsText } from './openRowsText.ts'
import { outletMissing } from './outlets.ts'
import cases from './undecided.cases.json'

const missingIn: Record<string, (row: unknown) => string[]> = {
  doors: (row) => doorMissing(row as DoorInput),
  aircons: (row) => airconMissing(row as AirconInput),
  lights: (row) => lightMissing(row as LightInput),
  outlets: (row) => outletMissing(row as OutletInput),
  cabinets: (row) => cabinetMissing(row as CabinetInput),
}

const home = { name: '王宅', clientName: '王太太' }
const bathroom = { title: '浴室：浴室門', missing: ['尺寸', '開向'] }

describe('what is still undecided', () => {
  it.each(cases)('$list $row.kind misses $missing', ({ list, row, missing }) => {
    expect(missingIn[list](row)).toEqual(missing)
  })

  it('names the first few rows only', () => {
    const rows = ['主臥', '次臥', '書房', '客廳'].map((space) => ({ title: `${space}：房間門`, missing: ['鎖'] }))
    expect(openRowsText([bathroom])).toBe('浴室：浴室門的尺寸、開向')
    expect(openRowsText(rows)).toBe('主臥：房間門的鎖；次臥：房間門的鎖；書房：房間門的鎖等')
  })
})

describe('the message that goes with an unfinished list', () => {
  it('tells how many rows are open and what to confirm', () => {
    const message = openListMessage(home, '室內門表', [bathroom], 3, false)
    expect(message).toContain('「王宅」的室內門表先給您看：2 項定好了，還有 1 項沒定（浴室：浴室門的尺寸、開向）')
    expect(message).toContain('定好的沒問題請按確認，沒定的等我定好再傳給您確認：')
  })

  it('does not ask for a confirmation when nothing is decided', () => {
    const message = openListMessage(home, '室內門表', [bathroom], 1, false)
    expect(message).toContain('現在還不用確認，我定好會再傳給您：')
    expect(message).not.toContain('請按確認')
  })

  it('says what changed when it was sent before', () => {
    expect(openListMessage(home, '室內門表', [bathroom], 3, true)).toContain('有更新，改了哪裡都標在最上面：2 項定好了，還有 1 項沒定')
  })
})
