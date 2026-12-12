import { describe, expect, it } from 'vitest'
import type { CrewWorkItem } from '../api/types.ts'
import { cancelledQuoteItems, crewChecklist } from './crewWork.ts'

function workItem(fields: Partial<CrewWorkItem>): CrewWorkItem {
  return { key: '', name: '', brandModel: '', unit: '處', quantityMilli: 1000, note: '', changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '', ...fields }
}

const items = [
  workItem({ key: 'quote:1', name: '陽台洗衣機排水' }),
  workItem({ key: 'quote:2', name: '廚房冷熱水出口', quantityMilli: 4000 }),
  workItem({ key: 'change:1', name: '陽台洗衣機排水', quantityMilli: -1000, changeOrderNumber: 2 }),
  workItem({ key: 'change:2', name: '廚房冷熱水出口', quantityMilli: -1000, changeOrderNumber: 3 }),
  workItem({ key: 'change:3', name: '主浴淨水器出水', changeOrderNumber: 2 }),
]

describe('cancelledQuoteItems', () => {
  it('marks quote items a change order fully deducts, not partly deducted ones', () => {
    expect(cancelledQuoteItems(items)).toEqual(new Map([['quote:1', 2]]))
  })

  it('needs the same unit to match', () => {
    expect(cancelledQuoteItems([items[0], { ...items[2], unit: '式' }]).size).toBe(0)
  })
})

describe('crewChecklist', () => {
  it('leaves out deductions and cancelled quote items', () => {
    expect(crewChecklist(items).map((item) => item.key)).toEqual(['quote:2', 'change:3'])
  })
})
