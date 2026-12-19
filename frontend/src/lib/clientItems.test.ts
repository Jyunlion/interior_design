import { describe, expect, it } from 'vitest'
import { clientItemDueSoon, clientItemLine, clientItemOverdue, clientItemsReminder, suggestedNeededBy } from './clientItems.ts'

describe('client items', () => {
  it('is due soon within three days until delivered', () => {
    expect(clientItemDueSoon({ status: 'pending', neededBy: '2026-12-16' }, '2026-12-13')).toBe(true)
    expect(clientItemDueSoon({ status: 'bought', neededBy: '2026-12-10' }, '2026-12-13')).toBe(true)
    expect(clientItemDueSoon({ status: 'pending', neededBy: '2026-12-17' }, '2026-12-13')).toBe(false)
    expect(clientItemDueSoon({ status: 'delivered', neededBy: '2026-12-13' }, '2026-12-13')).toBe(false)
    expect(clientItemDueSoon({ status: 'pending', neededBy: '' }, '2026-12-13')).toBe(false)
    expect(clientItemOverdue({ status: 'bought', neededBy: '2026-12-12' }, '2026-12-13')).toBe(true)
  })

  it('suggests two days before the trade starts', () => {
    expect(suggestedNeededBy('2026-12-01')).toBe('2026-11-29')
  })

  it('lists the items in the LINE reminder', () => {
    expect(clientItemLine({ name: '嵌燈', quantity: 12, specNote: '開孔 9.5 cm', neededBy: '2026-12-16' })).toBe('・嵌燈 ×12（開孔 9.5 cm），請於 12/16（三）前送到工地')
    const message = clientItemsReminder({ name: '信義區 陳宅', clientName: '王太太' }, [
      { name: '嵌燈', quantity: 12, specNote: '', neededBy: '2026-12-16' },
      { name: '冰箱', quantity: 1, specNote: '', neededBy: '' },
    ])
    expect(message).toBe(
      '王太太您好，「信義區 陳宅」有 2 項您自備的物品快到送工地的日期了：\n・嵌燈 ×12，請於 12/16（三）前送到工地\n・冰箱\n買好或送到後，可以在進度連結按「已買」或「已送到工地」，謝謝！',
    )
  })
})
