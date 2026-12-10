import { describe, expect, it } from 'vitest'
import { blankItem, draftAmount, duplicateItem, toDraftItems, toLineItems } from './items.ts'

describe('items', () => {
  it('converts drafts to line items with deductions as negative quantities', () => {
    const draft = { ...blankItem('木作'), name: '取消書櫃', quantity: '2', unitPrice: '15000', deduction: true }
    const { items, error } = toLineItems([draft])
    expect(error).toBe('')
    expect(items[0].quantityMilli).toBe(-2000)
    expect(draftAmount(draft)).toBe(-30000)
  })

  it('reports the first invalid item', () => {
    const ok = { ...blankItem(), name: '油漆', unitPrice: '1200' }
    const bad = { ...blankItem(), name: '天花板', quantity: '0', unitPrice: '3800' }
    expect(toLineItems([ok, bad]).error).toBe('第 2 項：數量要大於 0，最多三位小數')
  })

  it('restores deduction flag from saved items', () => {
    const [draft] = toDraftItems([
      { trade: '木作', name: '取消書櫃', unit: '式', quantityMilli: -1000, unitPrice: 30000, brandModel: '', note: '' },
    ])
    expect(draft.deduction).toBe(true)
    expect(draft.quantity).toBe('1')
  })

  it('duplicates an item with a new key', () => {
    const original = { ...blankItem('木作'), name: '系統櫃', unitPrice: '7800' }
    const copy = duplicateItem(original)
    expect(copy).toEqual({ ...original, key: copy.key })
    expect(copy.key).not.toBe(original.key)
  })
})
