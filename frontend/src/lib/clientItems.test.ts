import { describe, expect, it } from 'vitest'
import { clientItemDeadlineText, clientItemDueSoon, clientItemLine, clientItemOverdue, clientItemOverdueDays, clientItemsDueSummary, clientItemsReminder, suggestedNeededBy } from './clientItems.ts'

describe('client items', () => {
  it('is due soon within three days until delivered', () => {
    expect(clientItemDueSoon({ status: 'pending', neededBy: '2026-12-16' }, '2026-12-13')).toBe(true)
    expect(clientItemDueSoon({ status: 'bought', neededBy: '2026-12-10' }, '2026-12-13')).toBe(true)
    expect(clientItemDueSoon({ status: 'pending', neededBy: '2026-12-17' }, '2026-12-13')).toBe(false)
    expect(clientItemDueSoon({ status: 'delivered', neededBy: '2026-12-13' }, '2026-12-13')).toBe(false)
    expect(clientItemDueSoon({ status: 'pending', neededBy: '' }, '2026-12-13')).toBe(false)
    expect(clientItemOverdue({ status: 'bought', neededBy: '2026-12-12' }, '2026-12-13')).toBe(true)
  })

  it('counts overdue days instead of saying it is due soon', () => {
    expect(clientItemOverdueDays({ status: 'pending', neededBy: '2026-12-18' }, '2026-12-19')).toBe(1)
    expect(clientItemOverdueDays({ status: 'delivered', neededBy: '2026-12-10' }, '2026-12-19')).toBe(0)
    expect(clientItemOverdueDays({ status: 'pending', neededBy: '2026-12-19' }, '2026-12-19')).toBe(0)
    expect(clientItemDeadlineText({ status: 'bought', neededBy: '2026-12-16' }, '2026-12-19')).toBe('12/16（三）前送到・已逾期 3 天')
    expect(clientItemDeadlineText({ status: 'pending', neededBy: '2026-12-22' }, '2026-12-19')).toBe('12/22（二）前送到')
    const items = [
      { name: '冰箱', status: 'pending' as const, neededBy: '2026-12-18' },
      { name: '客廳吊燈', status: 'pending' as const, neededBy: '2026-12-22' },
    ]
    expect(clientItemsDueSummary(items, '2026-12-19')).toEqual(['冰箱已逾期 1 天，還沒送到工地。', '1 項自備品 3 天內要送到工地，還沒送到。'])
    expect(clientItemsDueSummary(items.slice(1), '2026-12-19')).toEqual(['1 項自備品 3 天內要送到工地，還沒送到。'])
  })

  it('marks overdue items in the LINE reminder', () => {
    const message = clientItemsReminder({ name: '信義區 陳宅', clientName: '王太太' }, [{ name: '冰箱', quantity: 1, specNote: '', neededBy: '2026-12-18', status: 'pending' }], 'https://x/s/p#client-item-3', '2026-12-19')
    expect(message).toContain('有 1 項您自備的物品要送到工地了')
    expect(message).toContain('・冰箱，請儘快送到工地\n')
  })

  it('suggests two days before the trade starts', () => {
    expect(suggestedNeededBy('2026-12-01')).toBe('2026-11-29')
  })

  it('lists the items in the LINE reminder', () => {
    expect(clientItemLine({ name: '嵌燈', quantity: 12, specNote: '開孔 9.5 cm', neededBy: '2026-12-16' })).toBe('・嵌燈 ×12（開孔 9.5 cm），請於 12/16（三）前送到工地')
    const message = clientItemsReminder({ name: '信義區 陳宅', clientName: '王太太' }, [
      { name: '嵌燈', quantity: 12, specNote: '', neededBy: '2026-12-16' },
      { name: '冰箱', quantity: 1, specNote: '', neededBy: '' },
    ], 'https://x/s/p#client-items')
    expect(message).toBe(
      '王太太您好，「信義區 陳宅」有 2 項您自備的物品快到送工地的日期了：\n・嵌燈 ×12，請於 12/16（三）前送到工地\n・冰箱\n買好或送到後，可以在這個連結按「我買好了」或「已送到工地」，謝謝！\nhttps://x/s/p#client-items',
    )
  })
})
