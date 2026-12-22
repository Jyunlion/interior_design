import { describe, expect, it } from 'vitest'
import type { Selection } from '../api/types.ts'
import { draftGroups, earlierChangeOrder, openItemsAt, optionLabels, rejectedPlaces, selectionEntries, unbilledDifferences } from './selections.ts'

function selection(id: number, location: string, item: string, status: Selection['status'] = 'draft'): Selection {
  return { id, caseId: 1, location, item, spec: `規格${id}`, note: '', trade: '', photoIds: [], status, confirmedAt: null, confirmedBy: '', createdAt: '' }
}

describe('selection options', () => {
  it('groups drafts with the same location and item as options', () => {
    const list = [selection(1, '主臥', '地板'), selection(2, '浴室', '壁磚'), selection(3, '主臥', '地板'), selection(4, '主臥', '地板', 'confirmed')]
    expect(draftGroups(list).map((g) => [g.title, g.options.map((o) => o.id)])).toEqual([
      ['主臥・地板', [1, 3]],
      ['浴室・壁磚', [2]],
    ])
    expect([...optionLabels(list)]).toEqual([
      [1, '選項 A'],
      [3, '選項 B'],
    ])
  })
})

describe('answered selections', () => {
  const confirmed = (id: number, at: string, patch: Partial<Selection> = {}): Selection => ({ ...selection(id, '客廳', '地板', 'confirmed'), confirmedAt: at, ...patch })
  const rejected = (id: number, at: string): Selection => ({ ...selection(id, '客廳', '地板', 'rejected'), rejectedAt: at })
  const first = '2026-12-20T00:00:00Z'
  const later = '2026-12-21T00:00:00Z'

  it('asks for new options only while the last answer was a rejection', () => {
    expect(rejectedPlaces([rejected(1, first), rejected(2, first)]).map((s) => s.id)).toEqual([2])
    expect(rejectedPlaces([confirmed(1, first), rejected(2, later)]).map((s) => s.id)).toEqual([2])
    expect(rejectedPlaces([rejected(1, first), confirmed(2, later)])).toEqual([])
    expect(rejectedPlaces([rejected(1, first), selection(2, '客廳', '地板')])).toEqual([])
  })

  it('bills only the latest confirmed difference that has no change order yet', () => {
    const old = confirmed(1, first, { priceDelta: 5000 })
    expect(unbilledDifferences([old, confirmed(2, later, { priceDelta: 9000 })]).map((s) => s.id)).toEqual([2])
    expect(unbilledDifferences([old, selection(2, '客廳', '地板')])).toEqual([])
    expect(unbilledDifferences([old, rejected(2, later)])).toEqual([])
    expect(unbilledDifferences([confirmed(1, first, { priceDelta: 0 }), selection(2, '客浴', '地磚', 'confirmed')])).toEqual([])
    expect(unbilledDifferences([confirmed(1, first, { priceDelta: 5000, changeOrderId: 3 })])).toEqual([])
  })

  it('points at an earlier change order for the same item unless the client refused it', () => {
    const next = confirmed(2, later, { priceDelta: 9000 })
    expect(earlierChangeOrder([confirmed(1, first, { changeOrderId: 3, changeOrderNumber: 1, changeOrderStatus: 'approved' }), next], next)).toBe(1)
    expect(earlierChangeOrder([confirmed(1, first, { changeOrderId: 3, changeOrderNumber: 1, changeOrderStatus: 'rejected' }), next], next)).toBeUndefined()
  })

  it('lists undecided items at a location once each', () => {
    const list = [selection(1, '客廳', '地板'), selection(2, '客廳', '地板'), selection(3, '客廳', '窗簾', 'confirmed'), selection(4, '主臥', '木皮')]
    expect(openItemsAt(list, ' 客廳 ')).toEqual(['地板'])
    expect(openItemsAt([rejected(1, first)], '客廳')).toEqual(['地板'])
    expect(openItemsAt([selection(1, '', '地板')], '')).toEqual([])
  })
})

describe('selectionEntries', () => {
  const confirmed = (id: number, item: string): Selection => ({ ...selection(id, '客廳', item, 'confirmed'), confirmedAt: '2026-12-10T00:00:00Z' })
  const list = [
    selection(1, '客廳', '窗簾'),
    confirmed(2, '磁磚'),
    selection(3, '客廳', '磁磚', 'declined'),
    confirmed(4, '窗簾'),
    { ...selection(5, '客廳', '燈具', 'rejected'), rejectedAt: '2026-12-11T00:00:00Z' },
    confirmed(6, '地板'),
  ]
  const shape = (needsTrade: (s: Selection) => boolean) => selectionEntries(list, needsTrade).map(({ confirmed: settled, rows }) => [settled?.id ?? null, rows.map(({ id }) => id)])

  it('puts a settled place and the options the client did not pick in one entry, and keeps every open one apart', () => {
    expect(shape(() => false)).toEqual([[null, [1]], [2, [2, 3]], [null, [4]], [null, [5]], [6, [6]]])
  })

  it('keeps a confirmed one open until its price difference is signed or settled', () => {
    const settled = (patch: Partial<Selection>) => selectionEntries([{ ...confirmed(1, '地板'), priceDelta: 9000, ...patch }], () => false)[0].confirmed !== undefined
    expect(settled({})).toBe(false)
    expect(settled({ changeOrderId: 3, changeOrderStatus: 'draft' })).toBe(false)
    expect(settled({ changeOrderId: 3, changeOrderStatus: 'sent' })).toBe(false)
    expect(settled({ changeOrderId: 3, changeOrderStatus: 'approved' })).toBe(true)
    expect(settled({ priceSettled: true })).toBe(true)
  })

  it('keeps a confirmed one open while its trade is missing', () => {
    expect(shape(({ id }) => id === 6)).toEqual([[null, [1]], [2, [2, 3]], [null, [4]], [null, [5]], [null, [6]]])
  })
})
