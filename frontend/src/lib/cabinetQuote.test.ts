import { describe, expect, it } from 'vitest'
import type { CabinetInput, CatalogItem } from '../api/types.ts'
import { cabinetCatalogOptions, cabinetQuote, measureCabinets, measuredForQuote } from './cabinetQuote.ts'
import { blankCabinet } from './cabinets.ts'
import { duplicateItem, toDraftItems, toLineItems, type DraftItem } from './items.ts'
import { applyChanges, applyPlans, changeOrderFor, changesSince, planFor } from './listQuote.ts'

let nextId = 0
const catalogItem = (trade: string, name: string, unitPrice: number, change: Partial<CatalogItem> = {}): CatalogItem => {
  nextId += 1
  return { id: nextId, trade, name, unit: '尺', unitPrice, brandModel: '', unitCost: 0, useCount: 0, ...change }
}
const cabinet = (space: string, name: string, widthCm: number | null, change: Partial<CabinetInput> = {}): CabinetInput => ({ ...blankCabinet(space), name, widthCm, depthCm: 40, ...change })

const cabinets = [
  cabinet('玄關', '鞋櫃', 120),
  cabinet('主臥', '衣櫃', 210),
  cabinet('客廳', '電視櫃', 303, { form: '矮櫃' }),
  cabinet('廚房', '下櫃', 240, { kind: '廚具', form: '矮櫃' }),
  cabinet('書房', '書櫃', null),
  cabinet('全室', '行李櫃', null, { kind: '業主想加', form: '' }),
]
const [tall, low] = measureCabinets(cabinets)
const [whole, half, tenth] = cabinetQuote.roundings
const lineOf = (quantity: string, count = 330): DraftItem => ({ key: 'q1', trade: '系統櫃', name: '系統衣櫃', unit: '尺', quantity, unitPrice: '6500', brandModel: '', note: '', deduction: false, cabinet: { kind: '系統櫃 高櫃', count } })

describe('measureCabinets', () => {
  it('adds up widths per kind and form, high and low apart, and says which cabinets it could not count', () => {
    const { counts, note } = measuredForQuote(cabinets)
    expect(counts.map(({ kind, count }) => [kind, count])).toEqual([['系統櫃 高櫃', 330], ['系統櫃 矮櫃', 303], ['廚具 矮櫃', 240]])
    expect(cabinetQuote.countText(tall)).toBe('系統櫃 高櫃 11 尺')
    expect(cabinetQuote.spacesText(tall)).toBe('玄關鞋櫃 120、主臥衣櫃 210，共 330 cm')
    expect(note).toBe('還沒填寬度，沒算進去：書房書櫃')
  })
})

describe('rounding to feet', () => {
  it('rounds up to a whole foot unless she picks a finer step, and never adds a foot to an exact width', () => {
    expect([whole, half, tenth].map(({ round }) => round(330))).toEqual(['11', '11', '10.9'])
    expect([whole, half, tenth].map(({ round }) => round(310))).toEqual(['11', '10.5', '10.3'])
    expect([whole, half, tenth].map(({ round }) => round(303))).toEqual(['10', '10', '10'])
    expect(whole.round(909)).toBe('30')
  })
})

describe('cabinetCatalogOptions', () => {
  it('offers cabinet prices by the foot that fit the form, not painting or other work', () => {
    const wardrobe = catalogItem('系統櫃', '系統衣櫃', 6500)
    const tv = catalogItem('系統櫃', '系統電視櫃', 4500)
    const catalog = [tv, wardrobe, catalogItem('木作', '木作櫃體', 7000), catalogItem('系統櫃', '櫃體噴漆', 900), catalogItem('系統櫃', '衣櫃拆除', 500), catalogItem('系統櫃', '衣櫃抽屜', 1500, { unit: '個' })]
    expect(cabinetCatalogOptions('系統櫃 高櫃', catalog)).toEqual([wardrobe])
    expect(cabinetCatalogOptions('系統櫃 矮櫃', catalog)).toEqual([tv])
    expect(cabinetCatalogOptions('木作 吊櫃', catalog).map(({ name }) => name)).toEqual(['木作櫃體'])
  })
})

describe('quote lines from the cabinet table', () => {
  it('keeps the measured width on the line through saving, but not on a copy', () => {
    const [line] = applyPlans(cabinetQuote, [], [planFor(cabinetQuote, low, {}, [], [], half)])
    expect(line).toMatchObject({ trade: '系統櫃', name: '系統櫃 矮櫃', unit: '尺', quantity: '10', cabinet: { kind: '系統櫃 矮櫃', count: 303 } })
    const { items: saved } = toLineItems([{ ...line, unitPrice: '4500' }])
    expect(saved[0]).toMatchObject({ cabinetKind: '系統櫃 矮櫃', cabinetWidthCm: 303 })
    expect(toDraftItems(saved)[0].cabinet).toEqual(line.cabinet)
    expect(duplicateItem(line).cabinet).toBeUndefined()
  })

  it('stays quiet when a small change still rounds to the quoted feet', () => {
    expect(changesSince(cabinetQuote, [lineOf('11')], [{ ...tall, count: 332 }])).toEqual([])
  })

  it('says which cabinets a line covers, and offers new sizes that still round to the same feet', () => {
    const [line] = applyPlans(cabinetQuote, [], [planFor(cabinetQuote, tall, {}, [], [])])
    expect(line.cabinet?.detail).toBe('玄關鞋櫃 寬 120 cm、主臥衣櫃 寬 210 cm')
    const { items: saved } = toLineItems([{ ...line, unitPrice: '4500' }])
    expect(saved[0].listDetail).toBe('玄關鞋櫃 寬 120 cm、主臥衣櫃 寬 210 cm')
    expect(toDraftItems(saved)[0].cabinet).toEqual(line.cabinet)
    const [wider] = measureCabinets([cabinet('玄關', '鞋櫃', 122), cabinet('主臥', '衣櫃', 210)])
    const [change] = changesSince(cabinetQuote, [line], [wider])
    expect(change).toMatchObject({ detailOnly: true, now: 332 })
    expect(applyChanges(cabinetQuote, [line], [change])[0]).toMatchObject({ quantity: '11', cabinet: { count: 332, detail: '玄關鞋櫃 寬 122 cm、主臥衣櫃 寬 210 cm' } })
  })

  it('fills in the cabinets of a line added before they were kept, without touching its feet', () => {
    const plan = planFor(cabinetQuote, tall, {}, [], [lineOf('10.9')])
    expect(plan).toMatchObject({ linked: true, quantity: '10.9' })
    expect(applyPlans(cabinetQuote, [lineOf('10.9')], [plan])[0]).toMatchObject({ quantity: '10.9', cabinet: { detail: '玄關鞋櫃 寬 120 cm、主臥衣櫃 寬 210 cm' } })
  })

  it('offers the new feet with the rounding used in the quote', () => {
    const now = [{ ...tall, count: 370 }]
    const [change] = changesSince(cabinetQuote, [lineOf('10.9')], now)
    expect(change).toMatchObject({ before: 330, now: 370, quoted: '10.9', next: '12.3' })
    expect(cabinetQuote.changeText(change)).toBe('系統櫃 高櫃：原本寬 330 cm（報價寫 10.9 尺），現在 370 cm（12.3 尺）')
    expect(applyChanges(cabinetQuote, [lineOf('10.9')], [change])[0]).toMatchObject({ quantity: '12.3', cabinet: { count: 370 } })
    expect(changeOrderFor(cabinetQuote, [change], []).reason).toBe('櫃體表有調整：系統櫃 高櫃 寬 330 cm（10.9 尺）改成 370 cm（12.3 尺）')
  })

  it('leaves outlet lines to the outlet list', () => {
    expect(changesSince(cabinetQuote, [{ ...lineOf('10'), cabinet: undefined, outlet: { kind: '雙插', count: 3 } }], [tall])).toEqual([])
  })
})
