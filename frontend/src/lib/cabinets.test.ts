import { describe, expect, it } from 'vitest'
import type { CabinetInput } from '../api/types.ts'
import { cabinetPresetsFor } from './cabinetPresets.ts'
import { blankCabinet, cabinetChanges, cabinetPending, cabinetsMessage, cabinetsNotListed, cabinetsSummary, formByHeight, sizeText } from './cabinets.ts'
import { cabinetGaps } from './sheetSummaries.ts'

const cabinet = (change: Partial<CabinetInput> = {}): CabinetInput => ({ ...blankCabinet('玄關'), name: '鞋櫃', widthCm: 120, depthCm: 40, ...change })

describe('cabinet sizes', () => {
  it('writes width, depth and height, and says which one is still open', () => {
    expect(sizeText(cabinet())).toBe('寬 120 × 深 40 cm × 高到頂')
    expect(sizeText(cabinet({ toCeiling: false, heightCm: 90 }))).toBe('寬 120 × 深 40 × 高 90 cm')
    expect(sizeText(cabinet({ toCeiling: false, widthCm: null }))).toBe('寬未定 × 深 40 cm × 高未定')
  })

  it('guesses the form from the height but leaves a wall cabinet alone', () => {
    const measured = (change: Partial<CabinetInput>) => formByHeight(cabinet({ toCeiling: false, form: '高櫃', ...change }))
    expect(measured({ heightCm: 45 })).toBe('矮櫃')
    expect(measured({ heightCm: 120 })).toBe('半高櫃')
    expect(measured({ form: '矮櫃', heightCm: 200 })).toBe('高櫃')
    expect(measured({ form: '矮櫃', toCeiling: true })).toBe('高櫃')
    expect(measured({ form: '吊櫃', heightCm: 70 })).toBe('吊櫃')
    expect(measured({ form: '矮櫃' })).toBe('矮櫃')
  })

  it('keeps a cabinet open until it has every size and the designer has answered the client', () => {
    expect(cabinetPending(cabinet())).toBe(false)
    expect(cabinetPending(cabinet({ widthCm: null }))).toBe(true)
    expect(cabinetPending({ ...cabinet(), checking: true })).toBe(true)
    expect(cabinetPending(cabinet({ kind: '業主想加', form: '' }))).toBe(true)
  })
})

describe('cabinet lists', () => {
  it('offers usual cabinets per space without a width, minus what is listed', () => {
    const presets = cabinetPresetsFor('主臥')
    expect(presets.map(({ name }) => name)).toEqual(['衣櫃', '床頭櫃', '化妝桌'])
    expect(presets.every(({ widthCm, space }) => widthCm === null && space === '主臥')).toBe(true)
    expect(cabinetsNotListed([{ space: '主臥', name: ' 衣 櫃' }], presets).map(({ name }) => name)).toEqual(['床頭櫃', '化妝桌'])
    expect(cabinetPresetsFor('全室')).toEqual([])
  })

  it('sums up kinds, open sizes and client wishes', () => {
    const listed = [cabinet(), cabinet({ name: '下櫃', kind: '廚具', widthCm: null }), cabinet({ name: '行李櫃', kind: '業主想加', form: '' })].map((one, index) => ({ ...one, id: index + 1 }))
    expect(cabinetsSummary(listed)).toBe('共 3 座：系統櫃 1、廚具 1')
    expect(cabinetGaps(listed)).toEqual([{ text: '1 座業主想加的還沒填規格', ids: [3] }, { text: '1 座尺寸未定', ids: [2], part: 'size' }])
  })

  it('says what changed on each cabinet', () => {
    const before = [{ ...cabinet({ door: '白色' }), id: 1 }, { ...cabinet({ name: '穿鞋椅' }), id: 2 }]
    const after = [{ ...cabinet({ widthCm: 150, door: '木紋', hardware: '抽屜', kind: '木作' }), id: 1 }, { ...cabinet({ space: '客廳', name: '電視櫃', toCeiling: false, heightCm: 45 }), id: 3 }]
    expect(cabinetChanges(before, after)).toEqual([
      '「玄關：鞋櫃」做法改成木作・高櫃，尺寸「寬 120 × 深 40 cm × 高到頂」改成「寬 150 × 深 40 cm × 高到頂」，門板改成木紋，五金改成抽屜',
      '新增「客廳：電視櫃（寬 120 × 深 40 × 高 45 cm）」',
      '拿掉「玄關：穿鞋椅（寬 120 × 深 40 cm × 高到頂）」',
    ])
  })

  it('asks for the first confirmation and for a later one in different words', () => {
    expect(cabinetsMessage({ name: '林宅', clientName: '林小姐' }, false)).toContain('師傅會照這張表製作')
    expect(cabinetsMessage({ name: '林宅', clientName: '林小姐' }, true)).toContain('櫃體表有更新')
  })
})
