import { describe, expect, it } from 'vitest'
import type { CrewMessageItem, CrewWorkItem } from '../api/types.ts'
import { cancelledQuoteItems, crewChecklist, crewWorkLine, crewWorkProgress } from './crewWork.ts'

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

  it('marks only the room a change order takes out', () => {
    const rooms = [
      workItem({ key: 'quote:1', name: '乳膠漆', space: '客廳', quantityMilli: 14000 }),
      workItem({ key: 'quote:2', name: '乳膠漆', space: '主臥', quantityMilli: 12000 }),
      workItem({ key: 'change:1', name: '乳膠漆', space: '主臥', quantityMilli: -12000, changeOrderNumber: 1 }),
    ]
    expect(cancelledQuoteItems(rooms)).toEqual(new Map([['quote:2', 1]]))
    expect(cancelledQuoteItems([...rooms, workItem({ key: 'change:2', name: '乳膠漆', quantityMilli: -14000, changeOrderNumber: 2 })])).toEqual(
      new Map([
        ['quote:2', 2],
        ['quote:1', 2],
      ]),
    )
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

describe('crewWorkProgress', () => {
  it('splits work into done and reported unfinished items', () => {
    const progress = crewWorkProgress(items, ['change:3', 'quote:1'])
    expect([...progress.done]).toEqual(['quote:2'])
    expect([...progress.unfinished]).toEqual(['change:3'])
    expect(progress.label).toBe('1 項完成・1 項還沒完成')
    expect(crewWorkProgress(items, []).label).toBe('2 項都完成')
  })
})

describe('crewWorkLine', () => {
  it('lists the work to do with quantities and no money', () => {
    const work: CrewMessageItem[] = [{ name: '廚房冷熱水出口', unit: '處', quantityMilli: 3000 }, { name: '主浴淨水器出水', unit: '處', quantityMilli: 1000 }]
    expect(crewWorkLine(work)).toBe('施工項目：廚房冷熱水出口 3處、主浴淨水器出水 1處')
    expect(crewWorkLine([])).toBe('')
  })

  it('keeps work that is not in the work order apart from the rest', () => {
    const own: CrewMessageItem = { name: '插座', unit: '個', quantityMilli: 4000 }
    const extra: CrewMessageItem = { ...own, quantityMilli: 2000, extraPay: 'open' }
    const less: CrewMessageItem = { name: '出線口', unit: '處', quantityMilli: -1000, extraPay: 'open' }
    const free: CrewMessageItem = { name: '面板', unit: '個', quantityMilli: 1000, extraPay: 'none' }
    expect(crewWorkLine([own, extra, less, free]).split('\n')).toEqual(['施工項目：插座 4個', '不在發包單裡，工錢另議：插座 2個、減作 出線口 1處', '不另計工錢：面板 1個'])
    expect(crewWorkLine([extra])).toBe('不在發包單裡，工錢另議：插座 2個')
  })

  it('caps long lists at eight items', () => {
    const many = Array.from({ length: 11 }, (_, index) => workItem({ key: `quote:${index}`, name: `項目${index + 1}`, unit: '式' }))
    expect(crewWorkLine(many)).toBe('施工項目：項目1 1式、項目2 1式、項目3 1式、項目4 1式、項目5 1式、項目6 1式、項目7 1式、項目8 1式 等 11 項')
  })
})

