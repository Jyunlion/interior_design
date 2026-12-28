import { describe, expect, it } from 'vitest'
import type { Selection } from '../api/types.ts'
import { groupChanges } from './selectionChanges.ts'

const option = (value: Partial<Selection>): Selection => ({ id: 1, caseId: 1, location: '客廳', item: '沙發', spec: '灰', note: '', trade: '', photoIds: [], status: 'draft', confirmedAt: null, confirmedBy: '', createdAt: '', ...value })
const change = (before: Partial<Selection>, after: Partial<Selection>) => groupChanges({ key: 'a', title: '客廳・沙發', options: [option(before)] }, { key: 'a', title: '客廳・沙發', options: [option(after)] }).map((line) => line.replaceAll('\u00a0', ' '))

describe('what the designer changed on an item', () => {
  it('speaks of what the client pays the shop, never of a price difference', () => {
    expect(change({ clientBuys: true, priceDelta: 48000 }, { clientBuys: true, priceDelta: 52000 })).toEqual(['改成「約 NT$ 52,000，您自己買」'])
    expect(change({ priceDelta: 48000 }, { clientBuys: true, priceDelta: 48000 })).toEqual(['改成「約 NT$ 48,000，您自己買」'])
    expect(change({ clientBuys: true, priceDelta: 48000 }, { priceDelta: 48000 })).toEqual(['改成設計師幫您買，加 NT$ 48,000'])
    expect(change({ priceDelta: 0 }, { priceDelta: 3000 })).toEqual(['價差從「已含在報價」改成「加 NT$ 3,000」'])
  })
})
