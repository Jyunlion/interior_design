import { describe, expect, it } from 'vitest'
import type { LightInput } from '../api/types.ts'
import { lightPresetsFor } from './lightPresets.ts'
import { amountText, blankLight, lightChanges, lightListed, lightPending, lightsNotListed, lightSpecText, lightsTotalText, withKind } from './lights.ts'
import { lightGaps } from './sheetSummaries.ts'

const light = (space: string, change: Partial<LightInput> = {}): LightInput => ({ ...blankLight(space), ...change })
const strip = (space: string, lengthCm: number | null, change: Partial<LightInput> = {}) => light(space, { kind: '燈條', watts: 10, lengthCm, ...change })

describe('lights', () => {
  it('counts lamps, and strips by length', () => {
    expect(lightSpecText(light('客廳', { quantity: 6, purpose: '天花' }))).toBe('嵌燈 ×6・9W・3000K・天花')
    expect(lightSpecText(strip('客廳', 320))).toBe('燈條 320 cm・每公尺 10W・3000K')
    expect(amountText(strip('客廳', null))).toBe('長度未定')
    expect(lightsTotalText([light('客廳', { kind: '吊燈' }), light('客廳', { quantity: 6 }), light('主臥', { quantity: 4 }), strip('客廳', 320), light('全室', { kind: '業主想加' })])).toBe('共 11 盞：嵌燈 10、吊燈 1；燈條共 320 cm')
  })

  it('changes the usual watts with the kind only when she has not typed her own, and drops the count for a strip', () => {
    expect(withKind(light('客廳', { quantity: 6 }), '燈條')).toMatchObject({ kind: '燈條', quantity: 1, watts: 10, lengthCm: null })
    expect(withKind(light('客廳', { watts: 13 }), '吊燈')).toMatchObject({ watts: 13 })
    expect(withKind(strip('客廳', 320), '嵌燈')).toMatchObject({ lengthCm: null, watts: 9 })
  })

  it('knows the same lamp again, and leaves out presets already planned with other watts', () => {
    const listed = [light('客廳', { quantity: 8, watts: 12, purpose: '天花' })]
    expect(lightListed(listed, light('客廳', { watts: 12, purpose: '天花' }))).toBe(true)
    expect(lightListed(listed, light('客廳', { purpose: '天花' }))).toBe(false)
    expect(lightsNotListed(listed, lightPresetsFor('客廳', 0, 3000)).map(({ kind }) => kind)).toEqual(['燈條'])
  })

  it('takes the colour from the caller and the downlight count from the area', () => {
    expect(lightPresetsFor('客廳', 0, 4000)[0]).toMatchObject({ kind: '嵌燈', quantity: 6, kelvin: 4000 })
    expect(lightPresetsFor('客廳', 250000, 3000)[0]).toMatchObject({ quantity: 14 })
    expect(lightPresetsFor('陽台', 60000, 3000)[0]).toMatchObject({ kind: '吸頂燈', quantity: 1 })
    expect(lightPresetsFor('全室', 0, 3000)).toEqual([])
  })

  it('says what changed between versions in plain words', () => {
    const before = [{ ...light('客廳', { quantity: 6, purpose: '天花' }), id: 1 }, { ...strip('客廳', 320), id: 2 }, { ...light('主臥'), id: 3 }]
    const after = [{ ...before[0], quantity: 8, kelvin: 4000 }, { ...before[1], lengthCm: 400 }, { ...light('書房', { quantity: 2 }), id: 4 }]
    expect(lightChanges(before, after)).toEqual(['「客廳：嵌燈（天花）」數量 6 改成 8，色溫 3000K 改成 4000K', '「客廳：燈條」長度 320 cm 改成 400 cm', '新增「書房：嵌燈 ×2」', '拿掉「主臥：嵌燈 ×1」'])
  })

  it('points out what is not settled yet', () => {
    const lights = [strip('客廳', null), light('主臥', { kelvin: null }), light('全室', { kind: '業主想加', kelvin: null, watts: null })].map((line, index) => ({ ...line, id: index + 1 }))
    expect(lightGaps(lights).map(({ text }) => text)).toEqual(['1 項業主想加的還沒填規格', '1 條燈條還沒填長度', '1 項色溫未定'])
    expect(lights.map(lightPending)).toEqual([true, false, true])
  })
})
