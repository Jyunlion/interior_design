import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CatalogItem, CrewAssignment, CrewContact, Expense, PunchItem, Selection } from './types.ts'
import { catalogApi } from './catalog.ts'
import { expensesApi } from './expenses.ts'
import { punchApi } from './punch.ts'
import { selectionsApi } from './selections.ts'
import { crewsApi } from './crews.ts'
import { visitsApi } from './visits.ts'

function sentBody(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const init = fetchMock.mock.calls[0][1] as RequestInit
  return JSON.parse(String(init.body))
}

describe('edit requests send only input fields', () => {
  afterEach(() => vi.unstubAllGlobals())

  const cases: [string, (fetchMock: ReturnType<typeof vi.fn>) => Promise<unknown>, string[]][] = [
    [
      'expense',
      () => expensesApi.updateExpense(1, { id: 1, caseId: 2, createdAt: 'x', spentOn: '2026-12-01', payee: '阿明', trade: '', amount: 1, note: '', paid: true, paidOn: '2026-12-02', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null } as Expense),
      ['amount', 'expectedPayOn', 'invoiceNo', 'note', 'paid', 'paidOn', 'payee', 'photoIds', 'reimbursable', 'spentOn', 'trade'],
    ],
    [
      'schedule',
      () =>
        visitsApi.updateCrewAssignment(1, {
          id: 1,
          caseId: 2,
          caseName: '王宅',
          caseAddress: '',
          trade: '水電',
          crewName: '',
          crewPhone: '',
          startsOn: '2026-12-01',
          endsOn: '2026-12-01',
          note: '',
        } as CrewAssignment),
      ['crewName', 'crewPhone', 'endsOn', 'note', 'startsOn', 'trade'],
    ],
    [
      'selection',
      () => selectionsApi.updateSelection(1, { id: 1, caseId: 2, status: 'draft', location: '', item: '磁磚', spec: '', note: '', photoIds: [] } as unknown as Selection),
      ['item', 'location', 'note', 'photoIds', 'spec'],
    ],
    [
      'punch item',
      () => punchApi.updatePunchItem(1, { id: 1, caseId: 2, status: 'open', location: '', description: '補漆', trade: '', photoIds: [] } as unknown as PunchItem),
      ['description', 'location', 'photoIds', 'trade'],
    ],
    [
      'catalog',
      () => catalogApi.updateCatalogItem(1, { id: 1, useCount: 3, trade: '', name: '燈', unit: '盞', unitPrice: 1, brandModel: '' } as CatalogItem),
      ['brandModel', 'name', 'trade', 'unit', 'unitPrice'],
    ],
    [
      'crew contact',
      () => crewsApi.updateCrewContact(1, { id: 1, lastWorkedOn: '2026-12-01', caseCount: 2, name: '阿明', trades: ['水電'], phone: '', lineId: '', note: '', aliases: ['水電阿明'] } as CrewContact),
      ['aliases', 'lineId', 'name', 'note', 'phone', 'trades'],
    ],
  ]

  it.each(cases)('%s', async (_name, call, keys) => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    await call(fetchMock)
    expect(Object.keys(sentBody(fetchMock)).sort()).toEqual(keys)
  })
})
