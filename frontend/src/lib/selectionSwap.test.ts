import { describe, expect, it } from 'vitest'
import { pauseMessage, readSwapPrice, swapCrewLine, swapOrderLine, swapTotal, toSwapPriceForm } from './selectionSwap.ts'

const original = { priceDelta: 12000 }
const eightPing = { quantityMilli: 8000, unit: '坪' }

describe('swap price', () => {
  it('starts with the known quantity and no price', () => {
    expect(toSwapPriceForm({ priceDelta: null }, original, eightPing)).toEqual({ choice: 'unstated', amount: '', quantity: '8', unit: '坪' })
  })

  it('stores the new difference from the quote, so either direction starts from the original', () => {
    const form = { amount: '800', quantity: '8', unit: '坪' }
    expect(readSwapPrice({ ...form, choice: 'extra' }, original)).toEqual({ delta: 18400, ...eightPing })
    expect(readSwapPrice({ ...form, choice: 'deduct' }, original)).toEqual({ delta: 5600, ...eightPing })
    expect(readSwapPrice({ ...form, choice: 'included' }, original)).toEqual({ delta: 12000, ...eightPing })
    expect(readSwapPrice({ ...form, choice: 'unstated' }, original)).toEqual({ delta: null, ...eightPing })
    expect(readSwapPrice({ choice: 'extra', amount: '3000', quantity: '', unit: '' }, { priceDelta: null })).toEqual({ delta: 3000, quantityMilli: 0, unit: '' })
    expect(swapTotal({ ...form, choice: 'deduct' })).toBe(-6400)
  })

  it('fills the form back with the price per unit, or the total when it does not divide', () => {
    expect(toSwapPriceForm({ priceDelta: 18400, ...eightPing }, original, eightPing)).toEqual({ choice: 'extra', amount: '800', quantity: '8', unit: '坪' })
    expect(toSwapPriceForm({ priceDelta: 12001, quantityMilli: 3000, unit: '坪' }, original, eightPing)).toEqual({ choice: 'extra', amount: '1', quantity: '', unit: '' })
  })

  it('names the field that is missing', () => {
    const wrong = (patch: object) => readSwapPrice({ choice: 'extra', amount: '800', quantity: '8', unit: '坪', ...patch }, original)
    expect([wrong({ amount: '' }), wrong({ quantity: '0' }), wrong({ unit: ' ' })].map((read) => 'field' in read && read.field)).toEqual(['amount', 'quantity', 'unit'])
  })
})

describe('swap warnings', () => {
  it('says how far the original already is', () => {
    expect(swapOrderLine({ vendor: '大同建材', arrivedOn: '', expectedOn: '' })).toBe('原本的已經向大同建材下訂，先跟廠商說暫緩')
    expect(swapOrderLine({ vendor: '大同建材', arrivedOn: '2026-12-20', expectedOn: '' })).toBe('原本的（大同建材）已經到貨，先問能不能退換')
    expect(swapCrewLine({ trade: '木作', crewName: '阿木', state: 'started' })).toBe('木作（阿木）已經進場，可能已經在做')
    expect(swapCrewLine({ trade: '木作', crewName: '', state: 'done' })).toBe('木作師傅已經完工，要換就得拆掉重做')
  })

  it('asks the crew to pause without naming the client or a price', () => {
    const text = pauseMessage({ crewName: '阿木' }, '林宅', { location: '客廳', item: '地板', spec: '超耐磨' }, 'https://x/s/t')
    expect(text).toContain('「林宅」的客廳・地板，業主想換款')
    expect(text).toContain('原本的「超耐磨」請先暫停')
    expect(text).toContain('https://x/s/t')
    expect(text).not.toContain('NT$')
  })
})
