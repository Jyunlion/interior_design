import { describe, expect, it } from 'vitest'
import type { SelectionToOrder } from '../api/types.ts'
import { defaultChoice, earliestOrderDay, groupByVendor, orderDay, parseLeadDays, submitLabel, vendorNames, vendorOrderMessage } from './selectionOrders.ts'

const tile: SelectionToOrder = {
  selectionId: 1, location: '客浴', item: '地磚', spec: '霧面灰', trade: '泥作', vendor: '大同建材', leadDays: 14, crewStartsOn: '2027-01-08', orderBy: '2026-12-25', priceUnsigned: false, previouslyItem: '',
}

describe('selectionOrders', () => {
  it('ticks everything except an unsigned price difference and an item that was ordered before', () => {
    expect(defaultChoice(tile)).toBe('order')
    expect(defaultChoice({ ...tile, priceUnsigned: true })).toBe('later')
    expect(defaultChoice({ ...tile, previouslyItem: '地磚 米白' })).toBe('later')
  })

  it('says a material is in stock instead of a lead time of 0 days', () => {
    expect(orderDay({ ...tile, leadDays: 0, inStock: true, orderBy: '2027-01-08' }, '2026-12-22').text).toBe('最晚 1/8（五）訂（泥作 1/8（五）進場，現貨）')
  })

  it('keeps the most urgent vendor first', () => {
    const orders = [tile, { ...tile, selectionId: 2, vendor: '' }, { ...tile, selectionId: 3, vendor: '大同建材 ' }]
    expect(groupByVendor(orders).map((group) => [group.vendor, group.orders.map((order) => order.selectionId)])).toEqual([['大同建材', [1, 3]], ['', [2]]])
    expect(vendorNames(orders)).toEqual(['大同建材'])
  })

  it('says the latest day to order, or why there is none', () => {
    expect(orderDay(tile, '2026-12-20')).toEqual({ text: '最晚 12/25（五）訂（泥作 1/8（五）進場，交期 14 天）', urgent: false })
    expect(orderDay(tile, '2026-12-22').urgent).toBe(true)
    expect(orderDay(tile, '2026-12-27')).toEqual({ text: '最晚 12/25（五）訂，已晚 2 天（泥作 1/8（五）進場，交期 14 天）', urgent: true })
    expect(orderDay({ ...tile, orderBy: '', leadDays: 0 }, '2026-12-22').text).toBe('泥作 1/8（五）進場')
    expect(orderDay({ ...tile, orderBy: '', crewStartsOn: '' }, '2026-12-22').text).toBe('還沒排泥作進場')
    expect(orderDay({ ...tile, orderBy: '', crewStartsOn: '', trade: '' }, '2026-12-22').text).toBe('沒設工種，算不出哪天要訂')
  })

  it('tells an order day that has passed from one still ahead', () => {
    expect([earliestOrderDay('2026-12-25', '2026-12-25'), earliestOrderDay('2026-12-25', '2026-12-26')]).toEqual(['最早 12/25（五）前要訂', '最早的 12/25（五）就該訂了'])
  })

  it('accepts whole days within a year only', () => {
    expect(['14', ' 7 ', '365', '１４'].map(parseLeadDays)).toEqual([14, 7, 365, 14])
    expect(['', '0', '366', '兩週', '1.5', '-3'].map(parseLeadDays)).toEqual([null, null, null, null, null, null])
  })

  it('names what the button will do', () => {
    expect([submitLabel(3, 2), submitLabel(3, 0), submitLabel(0, 1), submitLabel(0, 0)]).toEqual(['建立 3 筆下訂，2 項師傅自備', '建立 3 筆下訂', '記下 1 項師傅自備', '先勾要訂的材料'])
  })

  it('leaves out the day and the address when unknown', () => {
    expect(vendorOrderMessage('', [{ item: '門檻', note: ' ', crewStartsOn: '' }], ' ')).toBe('您好，想訂下面的材料：\n1. 門檻\n麻煩回覆有沒有貨、哪天可以送到，謝謝！')
  })
})
