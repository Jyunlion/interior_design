import { describe, expect, it } from 'vitest'
import { foldedSummary, itemOffers } from './selectionForm.ts'

const nothing = { spec: '', price: { choice: 'unstated' as const, amount: '' }, theirs: false, trade: '', deadline: {}, known: null, note: '' }

describe('itemOffers', () => {
  it('puts the items still open in the room first, then what that room usually needs', () => {
    expect(itemOffers('客浴', ['淋浴拉門', '壁磚']).slice(0, 6)).toEqual(['淋浴拉門', '壁磚', '地磚', '面盆', '龍頭', '馬桶'])
    expect(itemOffers('廚房', [])[0]).toBe('檯面')
    expect(itemOffers('主臥', [])[0]).toBe('木地板')
    expect(itemOffers('', [])).toHaveLength(9)
  })
})

describe('foldedSummary', () => {
  it('says only what is set', () => {
    expect(foldedSummary(nothing)).toBe('')
    expect(foldedSummary({ ...nothing, spec: '冠軍 60x60', price: { choice: 'extra', amount: '3,000' }, trade: '泥作', deadline: { decideBy: '2099-01-02' }, note: ' 錯縫 ' })).toBe('冠軍 60x60・加價 NT$ 3,000・泥作・1/2（五）前決定・錯縫')
    expect(foldedSummary({ ...nothing, price: { choice: 'included', amount: '' } })).toBe('已含在報價')
    expect(foldedSummary({ ...nothing, theirs: true, price: { choice: 'deduct', amount: '100' } })).toBe('')
    expect(foldedSummary({ ...nothing, theirs: true, price: { choice: 'extra', amount: '22000' } })).toBe('大約 NT$ 22,000')
  })

  it('tells the day from the schedule, or that the lead time is still open', () => {
    const known = { by: '2099-01-02', source: 'rule', trade: '泥作', crewStartsOn: '2099-01-05' } as const
    expect(foldedSummary({ ...nothing, known })).toBe('1/2（五）前決定')
    expect(foldedSummary({ ...nothing, known: { ...known, by: '' } })).toBe('還沒填交期')
  })
})
