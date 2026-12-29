import { describe, expect, it } from 'vitest'
import { longestWarranty, parseWarrantyItems, warrantyCheckinMessage, withCommonWarranty, workedTrades } from './warranty.ts'

const warranty = { startsOn: '2025-12-20', endsOn: '2026-12-20', daysLeft: 10, status: 'expiring' as const }

describe('warrantyCheckinMessage', () => {
  it('greets the client, names the end date and ends with the progress link', () => {
    expect(warrantyCheckinMessage({ name: '王宅', clientName: '王先生' }, warranty, 'https://x.test/s/tok')).toBe(
      '王先生您好，「王宅」的保固將在 2026/12/20 到期。到期前想請您在家裡看看有沒有需要處理的地方（漏水、門片、五金等），有的話直接在進度連結的「保固報修」拍照回報，我們會安排處理，謝謝！\nhttps://x.test/s/tok',
    )
  })

  it('falls back to a plain greeting without a client name', () => {
    expect(warrantyCheckinMessage({ name: '王宅', clientName: '' }, warranty, 'L')).toMatch(/^您好，「王宅」/)
  })
})

describe('withCommonWarranty', () => {
  it('appends the common trades that are not listed yet and drops blank rows', () => {
    const result = withCommonWarranty([
      { trade: '防水', months: '36', note: '' },
      { trade: '', months: '', note: '' },
    ])
    expect(result.map((item) => `${item.trade}:${item.months}`)).toEqual(['防水:36', '水電:24', '系統櫃:24', '木作:12', '油漆:12'])
  })
})

describe('parseWarrantyItems', () => {
  it('trims rows, skips blank ones and converts months', () => {
    expect(
      parseWarrantyItems([
        { trade: ' 防水 ', months: '60', note: ' 浴室 ' },
        { trade: '', months: '', note: '' },
      ]),
    ).toEqual({ items: [{ trade: '防水', months: 60, note: '浴室' }] })
  })

  it('rejects missing trades, bad months and duplicates', () => {
    expect(parseWarrantyItems([{ trade: '', months: '12', note: '' }])).toEqual({ error: '分項保固請填工種' })
    expect(parseWarrantyItems([{ trade: '水電', months: '0', note: '' }])).toEqual({ error: '「水電」的保固月數請填 1 到 120 的整數' })
    expect(parseWarrantyItems([{ trade: '水電', months: '1.5', note: '' }])).toHaveProperty('error')
    expect(
      parseWarrantyItems([
        { trade: '水電', months: '12', note: '' },
        { trade: '水電', months: '24', note: '' },
      ]),
    ).toEqual({ error: '分項保固的「水電」重複了' })
  })
})

describe('longestWarranty', () => {
  it('picks the warranty with the most days left', () => {
    expect(longestWarranty([warranty, { ...warranty, daysLeft: 400, status: 'active' as const }]).daysLeft).toBe(400)
  })
})

it('counts the trades of the signed contract as well as the crews that were scheduled', () => {
  const line = (trade: string, amount: number) => ({ trade, amount })
  const trades = workedTrades({
    schedule: [{ trade: '水電' }],
    quote: { items: [line('泥作', 36000), line('水電', 91000)] },
    changeOrders: [{ status: 'approved', items: [line('油漆', 5000), line('木作', -3000)] }, { status: 'sent', items: [line('空調', 5000)] }],
  })
  expect([...new Set(trades)]).toEqual(['泥作', '水電', '油漆'])
})
