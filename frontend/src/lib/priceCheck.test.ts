import { describe, expect, it } from 'vitest'
import { openQuote, priceCheck, repricedLine } from '../test/priceCheck.ts'
import { amountAdded, marginSteps, priceNews, repriceOf, thinItems, undoOf } from './priceCheck.ts'

const never = () => false
const always = () => true
const percents = (quote: ReturnType<typeof openQuote>, replaced = never) => marginSteps(quote, replaced).map(({ label, margin }) => [label, margin.percent, margin.atMost])

describe('price check', () => {
  it('compares the margin before, with the new cost, and after the update', () => {
    expect(percents(openQuote())).toEqual([
      ['原本', 30, false],
      ['不更新', 26, false],
      ['更新後', 29.5, false],
    ])
    expect(percents(openQuote({ status: 'sent' }))).toEqual([
      ['原本', 30, false],
      ['照新成本', 26, false],
    ])
    expect(percents(openQuote({ lines: [repricedLine({ newPrice: 5000 })] })).map(([label]) => label)).toEqual(['原本', '照新成本'])
    expect(percents(openQuote({ lines: [repricedLine({ newCost: 3000 })] })).map(([label]) => label)).toEqual(['原本', '更新後'])
  })

  it('does not call a cost that was never filled a loss', () => {
    const quote = openQuote({ margin: { revenue: 100000, cost: 40000, missingCost: 1 }, lines: [repricedLine({ cost: 0 })] })
    expect(percents(quote)).toEqual([
      ['原本', 60, true],
      ['更新後', 29.5, false],
    ])
    expect(priceNews(priceCheck({ open: [quote] }))?.detail).toBe('報價上還是舊的價錢')
    expect(marginSteps(openQuote({ margin: { revenue: 50000, cost: 0, missingCost: 1 }, lines: [repricedLine({ cost: 0, newCost: 0 })] }), never)).toEqual([])
  })

  it('leaves prices typed by hand unless they are chosen, and can go back', () => {
    const quote = openQuote({ lines: [repricedLine(), repricedLine({ position: 3, price: 5200, ownPrice: true }), repricedLine({ position: 4, price: 5200, ownPrice: true, cost: 3400 })] })
    const kept = repriceOf(quote, never)
    expect(kept.lines).toEqual([
      { position: 0, name: '貼磚', price: 5000, newPrice: 5500, cost: 3000, newCost: 3400 },
      { position: 3, name: '貼磚', price: 5200, newPrice: 5200, cost: 3000, newCost: 3400 },
    ])
    expect(amountAdded(quote, kept)).toBe(5000)
    const replaced = repriceOf(quote, always)
    expect(replaced.lines).toHaveLength(3)
    expect(amountAdded(quote, replaced)).toBe(11000)
    expect(undoOf(kept).lines[0]).toEqual({ position: 0, name: '貼磚', price: 5500, newPrice: 5000, cost: 3400, newCost: 3000 })
  })

  it('says what a price must be when only the cost went up', () => {
    const [item] = priceCheck().items
    const check = priceCheck({ targetPercent: 30, items: [{ ...item, newPrice: 5000, newCost: 3700 }, item] })
    expect(thinItems(check)).toEqual([{ item: check.items[0], percent: 26, enough: 5290 }])
    expect(thinItems({ ...check, targetPercent: 20 })).toEqual([])
    expect(priceNews(check)).toEqual({ title: '「貼磚」毛利剩 26%', detail: '成本漲了，單價還沒動', action: '看單價' })
  })

  it('stays quiet when nothing is affected', () => {
    expect(priceNews(priceCheck())).toBeNull()
    expect(priceNews(priceCheck({ open: [openQuote()] }))).toEqual({ title: '還沒簽的 1 份報價用到這些項目', detail: '照新成本，毛利共少 NT$\u00a04,000', action: '看報價' })
    expect(priceNews(priceCheck({ signed: [{ caseId: 3, caseName: '林宅', revenue: 100000, profit: 30000, profitAfter: 34000, atMost: false }] }))).toBeNull()
  })
})
