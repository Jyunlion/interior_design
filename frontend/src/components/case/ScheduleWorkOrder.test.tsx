import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseCrewAssignment, CrewWorkOrder, WorkOrderLine } from '../../api/types.ts'
import ScheduleTab from './ScheduleTab.tsx'

vi.mock('./ClientAppointments.tsx', () => ({ default: () => null }))
vi.mock('./lazyMoveIn.ts', () => ({ MoveInCard: () => null }))

const line: WorkOrderLine = { name: '配管', space: '', unit: '式', quantityMilli: 1000, unitPrice: 5000, sourceKey: 'quote:1:0', changeOrderNumber: 0 }
const extra: WorkOrderLine = { ...line, name: '追加項目 1', unitPrice: 0, sourceKey: 'change_order:3:0', changeOrderNumber: 1 }
const order: CrewWorkOrder = {
  id: 5, series: 0, version: 1, total: 5000, createdAt: '2026-12-20T02:00:00Z', confirmedAt: null, confirmedBy: '', objection: '', objectedBy: '', objectedAt: null,
  mode: 'unit', lines: [line], lumpSum: 0, withMaterials: true, startsOn: '2099-12-28', endsOn: '2099-12-30', payment: '', paymentNote: '', note: '',
}
const visit = {
  id: 9, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2099-12-28', endsOn: '2099-12-30', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: 5000, claimedPay: 0, dayRate: null,
} as unknown as CaseCrewAssignment

const link = { token: 'tok', drawings: [], selections: { confirmed: 0, waiting: 0 }, work: { hasConfirmedQuote: true, items: [{ name: '配管', unit: '式', quantityMilli: 1000 }, { name: '追加項目 1', unit: '式', quantityMilli: 1000, extraPay: 'open' }] } }

function openSchedule(first: Partial<CaseCrewAssignment>, afterSave: Partial<CaseCrewAssignment> = {}, path = '/') {
  let saved = false
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const current = { ...visit, ...first, ...(saved ? afterSave : {}) }
      const body = () => {
        if (init?.method === 'POST' && url.includes('/work-orders')) {
          saved = true
          return { ...visit, ...first, ...afterSave }
        }
        return url.endsWith('/link') ? link : url.endsWith('/work-order-draft') ? { ...order, lines: [line], materialsKnown: true, quotedAt: '', quoteRemark: '' } : url.endsWith('/7/schedule') ? (first.id === 0 ? [] : [current]) : []
      }
      return Promise.resolve(new Response(JSON.stringify(body()), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={[path]}>
      <ScheduleTab caseData={{ id: 7, name: '陳宅', summary: {} } as Case} />
    </MemoryRouter>,
  )
}

const shareLink = () => screen.queryByRole('link', { name: '預覽師傅畫面' })

describe('ScheduleTab work orders', () => {
  const scrolled: Element[] = []
  const originalScroll = Element.prototype.scrollIntoView

  beforeEach(() => {
    scrolled.length = 0
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this)
    }
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Element.prototype.scrollIntoView = originalScroll
  })

  it('asks about a signed extra before offering to send the saved order', async () => {
    openSchedule({}, { workOrders: [order], workOrderExtras: [extra] })
    fireEvent.click(await screen.findByRole('button', { name: '做發包單：阿明' }))
    fireEvent.click(await screen.findByRole('button', { name: '存發包單' }))
    const question = await screen.findByRole('alert', { name: '還沒加進發包單的項目' })
    expect(question).toHaveTextContent('追加項目 1 1 式')
    expect(question).toHaveTextContent('先決定怎麼算，再傳給師傅')
    expect(shareLink()).toBeNull()
    fireEvent.click(within(question).getByRole('button', { name: '工錢另議，先傳' }))
    await waitFor(() => expect(shareLink()).not.toBeNull())
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('施工項目：配管 1式\n不在發包單裡，工錢另議：追加項目 1 1式\n')
  })

  it('asks again from the send button, and sends once she says it needs no extra pay', async () => {
    openSchedule({ workOrders: [order], workOrderExtras: [extra] }, { workOrders: [order], workOrderExtras: [] })
    fireEvent.click(await screen.findByRole('button', { name: '傳給師傅' }))
    const question = await screen.findByRole('alert', { name: '還沒加進發包單的項目' })
    expect(shareLink()).toBeNull()
    fireEvent.click(within(question).getByRole('button', { name: '不用加' }))
    await waitFor(() => expect(shareLink()).not.toBeNull())
  })

  it('opens at the form when the chosen crew is not scheduled yet', async () => {
    openSchedule({ id: 0 }, {}, '/cases/7?tab=schedule&orderCrew=%E9%98%BF%E6%98%8E&orderTrade=%E6%B0%B4%E9%9B%BB')
    const notice = await screen.findByText(/先把阿明排進日期/)
    await waitFor(() => expect(scrolled.at(-1)).toContainElement(notice))
    expect(scrolled.at(-1)).toContainElement(screen.getByLabelText('進場日'))
    cleanup()
    scrolled.length = 0
    openSchedule({ id: 0 })
    await screen.findByText(/還沒有排程/)
    expect(scrolled).toEqual([])
  })
})
