import { afterEach, describe, expect, it } from 'vitest'
import { forgetPrices, pendingPrices, rememberPrices, settlePrices } from './pendingPrices.ts'

const moved = (id: number, oldPrice: number, newPrice: number, oldCost = 3000, newCost = 3000) => ({ id, oldPrice, newPrice, oldCost, newCost })

describe('prices waiting for the quote check', () => {
  afterEach(() => localStorage.clear())

  it('keeps the first price through a typo and forgets an item that went back', () => {
    rememberPrices([moved(1, 5000, 58000), moved(2, 800, 900)])
    rememberPrices([moved(1, 58000, 5800)])
    expect(pendingPrices()).toEqual([
      { id: 1, price: 5000, cost: 3000 },
      { id: 2, price: 800, cost: 3000 },
    ])
    rememberPrices([moved(1, 5800, 5000)])
    expect(pendingPrices()).toEqual([{ id: 2, price: 800, cost: 3000 }])
  })

  it('starts from the updated price once the drafts were updated', () => {
    rememberPrices([moved(1, 5000, 5500), moved(2, 800, 900)])
    settlePrices(true)
    rememberPrices([moved(1, 5500, 6000)])
    expect(pendingPrices()[0]).toEqual({ id: 1, price: 5500, cost: 3000 })
    expect(pendingPrices()).toHaveLength(2)
    forgetPrices()
    expect(pendingPrices()).toEqual([])
  })

  it('ignores an edit that moved no price', () => {
    rememberPrices([moved(1, 5000, 5000)])
    expect(pendingPrices()).toEqual([])
  })
})
