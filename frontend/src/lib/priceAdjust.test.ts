import { describe, expect, it } from 'vitest'
import { blankItem, toLineItems, type DraftItem } from './items.ts'
import { adjustDrafts, adjustPrice, defaultPriceAdjustSettings, draftTrades, parseRule, typedAdjustment } from './priceAdjust.ts'

function draft(trade: string, name: string, unitPrice: string, unitCost = ''): DraftItem {
  return { ...blankItem(trade), name, unitPrice, unitCost }
}

describe('adjustPrice', () => {
  it.each([
    [333, 'percent', 5, 350, false],
    [255, 'percent', 10, 281, false],
    [3800, 'percent', 5, 3990, false],
    [1250, 'percent', 3, 1290, false],
    [950, 'percent', 10, 1050, false],
    [900, 'percent', 11, 999, false],
    [1201, 'percent', -50, 601, false],
    [1000, 'amount', 123, 1123, false],
    [300, 'amount', -500, 0, true],
    [300, 'amount', -300, 0, false],
    [0, 'amount', 500, 0, false],
  ] as const)('%d %s %d → %d', (price, mode, value, want, clamped) => {
    expect(adjustPrice(price, { mode, value })).toEqual({ price: want, clamped })
  })
})

describe('parseRule', () => {
  it('accepts signs and percent suffix within range', () => {
    expect(parseRule({ ...defaultPriceAdjustSettings, value: '+5%' }).rule).toEqual({ mode: 'percent', value: 5 })
    expect(parseRule({ ...defaultPriceAdjustSettings, mode: 'amount', value: '-200' }).rule).toEqual({ mode: 'amount', value: -200 })
  })

  it('takes the direction from the button because the iPhone number pad has no minus sign', () => {
    expect(parseRule({ ...defaultPriceAdjustSettings, direction: 'down', value: '10' }).rule).toEqual({ mode: 'percent', value: -10 })
    expect(parseRule({ ...defaultPriceAdjustSettings, direction: 'down', mode: 'amount', value: '200' }).rule).toEqual({ mode: 'amount', value: -200 })
    expect(parseRule({ ...defaultPriceAdjustSettings, direction: 'down', value: '51' }).rule).toBeNull()
  })

  it('moves a typed sign to the direction', () => {
    expect(typedAdjustment('-10')).toEqual({ direction: 'down', value: '10' })
    expect(typedAdjustment('－10')).toEqual({ direction: 'down', value: '10' })
    expect(typedAdjustment('+5')).toEqual({ direction: 'up', value: '5' })
    expect(typedAdjustment('10')).toEqual({ value: '10' })
  })

  it('rejects out-of-range or fractional values', () => {
    expect(parseRule({ ...defaultPriceAdjustSettings, value: '101' }).problem).toContain('調低最多 50%')
    expect(parseRule({ ...defaultPriceAdjustSettings, value: '-51' }).rule).toBeNull()
    expect(parseRule({ ...defaultPriceAdjustSettings, value: '2.5' }).problem).not.toBe('')
    expect(parseRule({ ...defaultPriceAdjustSettings, mode: 'amount', value: '1000001' }).rule).toBeNull()
  })

  it('treats empty and zero as nothing to do', () => {
    expect(parseRule(defaultPriceAdjustSettings)).toEqual({ rule: null, problem: '' })
    expect(parseRule({ ...defaultPriceAdjustSettings, value: '0' })).toEqual({ rule: null, problem: '' })
  })
})

describe('adjustDrafts', () => {
  const drafts = [draft('木作', '平釘天花板', '3800', '2500'), draft('油漆', '乳膠漆', '1200', '700'), draft('木作', '層板', ''), draft('', '雜項', '300')]

  it('only touches the chosen trades and priced items', () => {
    const { drafts: adjusted, changes } = adjustDrafts(drafts, { ...defaultPriceAdjustSettings, trades: ['木作'] }, { mode: 'percent', value: 5 })
    expect(changes).toHaveLength(1)
    expect(adjusted[0].unitPrice).toBe('3990')
    expect(adjusted[0].unitCost).toBe('2500')
    expect(adjusted[1]).toBe(drafts[1])
    expect(adjusted[2]).toBe(drafts[2])
  })

  it('adjusts cost when asked and clamps negatives to zero', () => {
    const { drafts: adjusted, changes } = adjustDrafts(drafts, { ...defaultPriceAdjustSettings, includeCost: true }, { mode: 'amount', value: -1000 })
    expect(adjusted.map((item) => item.unitPrice)).toEqual(['2800', '200', '', '0'])
    expect(adjusted[0].unitCost).toBe('1500')
    expect(adjusted[1].unitCost).toBe('0')
    expect(changes.filter((change) => change.clamped).map((change) => change.label)).toEqual(['乳膠漆', '雜項'])
  })

  it('keeps the usual price of a line lowered for this client, and marks a cost lowered with it', () => {
    const settings = { ...defaultPriceAdjustSettings, trades: ['木作'], includeCost: true }
    const { drafts: lowered } = adjustDrafts(drafts, settings, { mode: 'percent', value: -10 })
    const { drafts: again } = adjustDrafts(lowered, settings, { mode: 'percent', value: -10 })
    const { drafts: raised } = adjustDrafts(drafts, settings, { mode: 'percent', value: 10 })
    expect([lowered, again, raised].map(([ceiling]) => toLineItems([ceiling]).items[0])).toMatchObject([{ unitPrice: 3420, usualPrice: 3800, usualCost: 2500 }, { unitPrice: 3080, usualPrice: 3800, usualCost: 2500 }, { unitPrice: 4180 }])
    expect(toLineItems([raised[0]]).items[0]).not.toHaveProperty('usualPrice')
  })

  it('lists priced trades including items without a trade', () => {
    expect(draftTrades(drafts)).toEqual(['', '木作', '油漆'])
  })
})
