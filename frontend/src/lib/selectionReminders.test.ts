import { describe, expect, it } from 'vitest'
import type { CaseClientTodo, MaterialOrder, Selection, SelectionToOrder } from '../api/types.ts'
import { reminderText, selectionNextStep, selectionReminders, waitingText, type SelectionFacts } from './selectionReminders.ts'

const today = '2026-12-24'

function selection(id: number, more: Partial<Selection> = {}): Selection {
  return { id, caseId: 1, location: '客廳', item: `項目${id}`, spec: '', note: '', trade: '', photoIds: [], status: 'draft', confirmedAt: null, confirmedBy: '', createdAt: '', ...more }
}

const toOrder = (more: Partial<SelectionToOrder> = {}): SelectionToOrder => ({ selectionId: 9, location: '主浴', item: '壁磚', spec: '', trade: '泥作', vendor: '', leadDays: 14, crewStartsOn: '2027-03-01', orderBy: '2027-02-12', priceUnsigned: false, previouslyItem: '', ...more })
const sent = (more: Partial<CaseClientTodo> = {}) => ({ kind: 'selections', count: 1, token: 'tok', since: '2026-12-18T02:00:00Z', waitingDays: 6, overdue: false, ...more }) as CaseClientTodo
const order = (more: Partial<MaterialOrder>) => ({ id: 1, item: '龍頭', vendor: '', arrivedOn: '', orderedOn: '2026-12-01', expectedOn: '', warnings: [], selectionId: null, ...more }) as MaterialOrder
const nothing: SelectionFacts = { selections: [], orders: [], toOrder: [], waiting: null, missing: [] }

const texts = (facts: Partial<SelectionFacts>) => selectionReminders({ ...nothing, ...facts }, today).map(reminderText)
const step = (facts: Partial<SelectionFacts>) => {
  const all = { ...nothing, ...facts }
  return selectionNextStep(selectionReminders(all, today), all.orders, today)
}

describe('selectionReminders', () => {
  it('lists every pending thing, the most urgent first', () => {
    const rejected = selection(3, { status: 'rejected', rejectedAt: '2026-12-20T00:00:00Z' })
    const priced = selection(4, { status: 'confirmed', confirmedAt: '2026-12-20T00:00:00Z', priceDelta: 5000 })
    expect(
      texts({
        selections: [selection(1), rejected, priced],
        orders: [order({ warnings: ['overdue'] }), order({ id: 2, selectionState: 'reopened' }), order({ id: 3, warnings: ['overdue'], arrivedOn: '2026-12-20' })],
        toOrder: [toOrder({ orderBy: '2026-12-26' })],
        missing: [{ selection: priced, trade: '泥作' }],
        summary: { clientItemsDue: 2, sizesToReview: 1 },
      }),
    ).toEqual(['1 項逾期未到', '1 項要跟廠商改單', '1 項該下訂', '1 項還沒請業主選', '1 項業主都不喜歡', '1 項有價差', '1 項沒設工種', '2 項自備品快到期', '1 項家電尺寸改過'])
  })

  it('moves what can still wait to the end, and says nothing when nothing is pending', () => {
    const rejected = selection(3, { status: 'rejected', rejectedAt: '2026-12-20T00:00:00Z' })
    expect(texts({ selections: [selection(1), rejected], toOrder: [toOrder()], waiting: sent({ since: '2026-12-23T02:00:00Z', waitingDays: 1 }) })).toEqual(['1 項業主都不喜歡', '1 項還沒下訂', '1 項等業主選'])
    expect(texts({})).toEqual([])
  })

  it('does not guess whether the link was sent before that is known', () => {
    expect(texts({ selections: [selection(1)], waiting: undefined })).toEqual([])
  })

  it('says how long the client has had the link and which day passed', () => {
    const [reminder] = selectionReminders({ ...nothing, selections: [selection(1)], waiting: sent() }, today)
    expect(reminder.kind === 'waiting' && waitingText(reminder, today)).toBe('已等業主 6 天，還有 1 項沒選')
  })
})

describe('selectionNextStep', () => {
  it('orders what is due first, then reminds, then asks, then orders the rest', () => {
    const open = { selections: [selection(1)] }
    expect(step({ ...open, waiting: sent(), toOrder: [toOrder({ orderBy: '2026-12-24' })] })).toBe('order')
    expect(step({ ...open, waiting: sent(), toOrder: [toOrder()] })).toBe('remind')
    expect(step({ ...open, toOrder: [toOrder()] })).toBe('ask')
    expect(step({ toOrder: [toOrder()] })).toBe('order')
    expect(step({})).toBe('add')
  })

  it('leaves ordering in the list, not on the main button, until the quote is signed', () => {
    expect(step({ toOrder: [toOrder()], beforeSigning: true })).toBe('add')
    expect(step({ toOrder: [toOrder({ orderBy: '2026-12-24' })], beforeSigning: true })).toBe('order')
    expect(texts({ toOrder: [toOrder()], beforeSigning: true })).toEqual(['1 項選好了，報價簽完再下訂'])
  })

  it('does not push a reminder twice, beside another green button, or an order nobody ticked', () => {
    const open = { selections: [selection(1)] }
    expect(step({ ...open, waiting: sent({ lastRemindedAt: '2026-12-23T02:00:00Z' }) })).toBe('add')
    expect(step({ ...open, waiting: sent(), orders: [order({ selectionId: 5, orderedOn: today })] })).toBe('add')
    expect(step({ toOrder: [toOrder({ priceUnsigned: true })] })).toBe('add')
  })
})
