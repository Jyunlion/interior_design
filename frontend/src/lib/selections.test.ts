import { describe, expect, it } from 'vitest'
import type { Selection } from '../api/types.ts'
import { currentOptions, draftGroups, earlierChangeOrder, openItemsAt, openPriceNote, optionLabels, rejectedPlaces, unbilledDifferences } from './selections.ts'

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

describe('currentOptions', () => {
  const confirmed = (id: number, item: string, at = '2026-12-10T00:00:00Z'): Selection => ({ ...selection(id, '客廳', item, 'confirmed'), confirmedAt: at })
  const rejected = (id: number, at: string): Selection => ({ ...selection(id, '客廳', '窗簾', 'rejected'), rejectedAt: at })
  const shape = (rows: Selection[]) => {
    const { stage, current } = currentOptions(rows)
    return [stage, current.map(({ id }) => id)]
  }

  it('shows the options still waiting, whatever was decided before', () => {
    expect(shape([confirmed(1, '窗簾'), selection(2, '客廳', '窗簾'), selection(3, '客廳', '窗簾')])).toEqual(['choosing', [2, 3]])
  })

  it('shows the picked one, or the last round when the client liked none', () => {
    expect(shape([confirmed(1, '窗簾'), selection(2, '客廳', '窗簾', 'declined')])).toEqual(['decided', [1]])
    expect(shape([rejected(1, '2026-12-01T00:00:00Z'), rejected(2, '2026-12-11T00:00:00Z'), rejected(3, '2026-12-11T00:00:00Z')])).toEqual(['redo', [2, 3]])
    expect(shape([rejected(1, '2026-12-01T00:00:00Z'), confirmed(2, '窗簾')])).toEqual(['decided', [2]])
    expect(shape([selection(1, '客廳', '窗簾', 'declined')])).toEqual(['passed', [1]])
  })

  it('says what is still open about the price', () => {
    const note = (patch: Partial<Selection>) => openPriceNote({ ...confirmed(1, '地板'), priceDelta: 9000, ...patch })
    expect(note({})).toBe('價差還沒開變更單')
    expect(note({ priceDelta: null })).toBe('')
    expect(note({ priceSettled: true })).toBe('價差不另開變更單')
    expect(note({ changeOrderId: 3, changeOrderNumber: 1, changeOrderStatus: 'draft' })).toBe('變更單 #1：草稿還沒傳給業主')
    expect(note({ changeOrderId: 3, changeOrderNumber: 1, changeOrderStatus: 'approved' })).toBe('')
  })
})
