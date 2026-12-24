import { describe, expect, it } from 'vitest'
import { changedPlace, goBack, goForward, record, startHistory } from './itemHistory.ts'
import { blankItem, toDraftItems, toLineItems, type DraftItem } from './items.ts'

function named(trade: string, name: string, over: Partial<DraftItem> = {}): DraftItem {
  return { ...blankItem(trade), name, unitPrice: '1000', ...over }
}

const items = [named('木作', '天花板'), named('水電', '插座')]
const priced = (unitPrice: string) => items.with(0, { ...items[0], unitPrice })

describe('undoing changes to the item table', () => {
  it('takes one visit to a cell as one step, and goes back and forward', () => {
    let history = record(startHistory(items), priced('2'), 'a')
    history = record(history, priced('25'), 'a')
    history = record(history, priced('2500'), 'a')
    history = record(history, priced('3000'), 'b')
    const back = goBack(history)
    expect(back?.shown[0].unitPrice).toBe('2500')
    const start = back && goBack(back)
    expect(start?.shown).toBe(items)
    expect(start && goBack(start)).toBeNull()
    const again = start && goForward(start)
    expect(again?.shown[0].unitPrice).toBe('2500')
    expect(again && record(again, items.slice(1)).future).toEqual([])
  })

  it('is not a step when saving only tidied the same content, or when a cell was put back', () => {
    const changed = record(startHistory(items), priced('3.5萬'), 'a')
    const saved = toDraftItems(toLineItems(changed.shown).items)
    const after = record(changed, saved)
    expect(after.past).toHaveLength(1)
    expect(goBack(after)?.shown).toBe(items)
    const restored = record(record(startHistory(items), priced('5'), 'a'), priced('1000'), 'a')
    expect(goBack(restored)).toBeNull()
  })

  it('keeps the last 100 steps', () => {
    let history = startHistory(items)
    for (let price = 1; price <= 120; price++) {
      history = record(history, priced(String(price)))
    }
    expect(history.past).toHaveLength(100)
  })

  it('knows which cell to go to', () => {
    const [ceiling, outlet] = items
    expect(changedPlace(items, priced('5'))).toEqual({ key: ceiling.key, field: 'unitPrice' })
    expect(changedPlace(items, items.slice(1))).toEqual({ key: outlet.key, field: 'name' })
    expect(changedPlace(items.slice(1), items)).toEqual({ key: ceiling.key, field: 'name' })
    expect(changedPlace(items, [{ ...ceiling, deduction: true }, outlet])).toEqual({ key: ceiling.key, field: 'quantity' })
    expect(changedPlace(items, items)).toBeNull()
    expect(changedPlace(items, [])).toBeNull()
  })
})
