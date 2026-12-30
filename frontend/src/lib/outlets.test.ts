import { describe, expect, it } from 'vitest'
import type { OutletInput } from '../api/types.ts'
import { presetsFor } from './outletPresets.ts'
import { heightText, notListed, outletChanges, outletListed, outletsMessage, outletsTotalText, requestListed } from './outlets.ts'
import { outletGaps } from './sheetSummaries.ts'

const outlet = (change: Partial<OutletInput> = {}): OutletInput => ({ space: '廚房', kind: '雙插', quantity: 2, heightCm: 110, purpose: '電鍋', note: '', ...change })

describe('presetsFor', () => {
  it('knows the kind of space from its name, including named rooms', () => {
    expect(presetsFor('廚房').map(({ purpose }) => purpose)).toContain('洗碗機')
    expect(presetsFor('客用浴室')).toEqual(presetsFor('主浴').map((preset) => ({ ...preset, space: '客用浴室' })))
    expect(presetsFor('主臥').some(({ purpose }) => purpose === '床頭兩側')).toBe(true)
    expect(presetsFor('全室')).toEqual([])
  })

  it('leaves out what the list already has', () => {
    const presets = presetsFor('臥室')
    expect(notListed([{ ...presets[0], quantity: 9, heightCm: 75 }], presets)).toEqual(presets.slice(1))
  })
})

describe('outlet lines', () => {
  it('treats the same kind, purpose and height in a space as one line, whatever the quantity', () => {
    expect(outletListed([outlet()], outlet({ quantity: 5, purpose: ' 電 鍋' }))).toBe(true)
    expect(outletListed([outlet()], outlet({ heightCm: null }))).toBe(false)
    expect(outletListed([outlet()], outlet({ space: '餐廳' }))).toBe(false)
  })

  it('matches a client request by space and purpose', () => {
    expect(requestListed([{ space: '全室', purpose: '掃地機器人' }], { space: ' ', purpose: '掃地 機器人' })).toBe(true)
  })

  it('adds up quantities by kind and names an undecided height', () => {
    expect(outletsTotalText([outlet(), outlet({ quantity: 3 }), outlet({ kind: '網路', quantity: 1 })])).toBe('共 6 個：雙插 5、網路 1')
    expect(outletsTotalText([outlet({ kind: '業主想加', quantity: 1 })])).toBe('')
    expect([heightText(null), heightText(0), heightText(30)]).toEqual(['高度未定', '離地 0 cm', '離地 30 cm'])
  })

  it('lists what is still open: client wishes and undecided heights, but not the height of a light', () => {
    const rows = [outlet(), outlet({ heightCm: null }), outlet({ kind: '燈具出線', heightCm: null }), outlet({ kind: '業主想加', heightCm: null })].map((row, index) => ({ ...row, id: index + 1 }))
    expect(outletGaps(rows)).toEqual([{ text: '1 項業主想加的還沒填規格', ids: [4] }, { text: '1 項高度未定', ids: [2], part: 'height' }])
  })

  it('says what changed on each line in words', () => {
    const before = [{ id: 1, ...outlet() }, { id: 2, ...outlet({ kind: '網路', purpose: '' }) }]
    const after = [{ id: 1, ...outlet({ quantity: 3, heightCm: 90, note: '避開爐台' }) }, { id: 3, ...outlet({ kind: '單插', purpose: '冰箱', quantity: 1 }) }]
    expect(outletChanges(before, after)).toEqual(['「廚房：雙插（電鍋）」數量 2 改成 3，高度 110 cm 改成 90 cm，備註改成「避開爐台」', '新增「廚房：單插（冰箱） ×1」', '拿掉「廚房：網路 ×2」'])
    expect(outletChanges(before, before)).toEqual([])
  })

  it('asks for the first look and for another look after changes in different words', () => {
    const caseData = { name: '林宅', clientName: '林小姐' }
    expect(outletsMessage(caseData, false)).not.toContain('有更新')
    expect(outletsMessage(caseData, true)).toContain('有更新')
  })
})
