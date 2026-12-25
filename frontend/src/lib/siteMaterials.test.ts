import { describe, expect, it } from 'vitest'
import type { OpenMaterialOrder } from '../api/types.ts'
import { groupSiteMaterials, orderedMaterial, siteMaterials } from './siteMaterials.ts'

const today = '2026-12-19'

const order = (id: number, over: Partial<OpenMaterialOrder>): OpenMaterialOrder => ({
  id,
  caseId: 7,
  caseName: '林宅',
  caseAddress: '',
  item: '地磚',
  vendor: '',
  note: '',
  trade: '泥作',
  orderedOn: '2026-12-10',
  expectedOn: '',
  arrivedOn: '',
  crewStartsOn: '',
  warnings: [],
  expenseId: null,
  expenseAmount: 0,
  selectionId: null,
  createdAt: '2026-12-10T02:00:00Z',
  ...over,
})

describe('siteMaterials', () => {
  it('groups by the crew entry, with Sunday as the last day of this week and the asked ones last', () => {
    const groups = groupSiteMaterials(
      [
        order(1, { expectedOn: '2026-12-28' }),
        order(2, { expectedOn: '2026-12-20', crewStartsOn: '2026-12-27' }),
        order(3, {}),
        order(4, { crewStartsOn: '2026-12-22' }),
        order(5, { expectedOn: '2026-12-20' }),
        order(6, { expectedOn: '2026-12-21' }),
        order(7, { expectedOn: '2026-12-17', warnings: ['overdue'] }),
        order(8, { expectedOn: '2026-12-26', crewStartsOn: '2026-12-24', warnings: ['late_for_crew'] }),
        order(9, { expectedOn: '2026-12-23', crewStartsOn: '2026-12-23', askedOn: '2026-12-18' }),
      ].map((listed) => orderedMaterial(listed, today)),
      today,
    )
    expect(groups.map(({ when, materials }) => [when, ...materials.map(({ key }) => key)])).toEqual([
      ['holds_up', 'order-7', 'order-4', 'order-8', 'order-9'],
      ['this_week', 'order-5'],
      ['next_week', 'order-6', 'order-2'],
      ['later', 'order-1'],
      ['undated', 'order-3'],
    ])
  })

  it('counts a crew request without a day as urgent and a client item by its crew when it has no day', () => {
    const request = { caseId: 7, caseName: '林宅', trade: '泥作', requester: '阿昌', item: '矽利康', quantity: '' }
    const item = { caseId: 7, caseName: '林宅', name: '嵌燈', quantity: 1, trade: '水電', status: 'pending' as const, neededBy: '' }
    const found = siteMaterials(
      {
        orders: [],
        toOrder: [],
        undecided: [],
        selectionLinks: [],
        requests: [{ ...request, id: 1, neededOn: '' }, { ...request, id: 2, neededOn: '2027-01-05' }],
        clientItems: [{ ...item, id: 3, crewStartsOn: '2026-12-22' }, { ...item, id: 4, crewStartsOn: '2027-01-05' }],
      },
      today,
    )
    expect(found.filter(({ holdsUp }) => holdsUp).map(({ key }) => key)).toEqual(['request-1', 'item-3'])
  })
})
