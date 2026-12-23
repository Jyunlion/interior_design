import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SelectionOrders, SelectionToOrder } from '../../api/types.ts'
import SelectionsToOrder from './SelectionsToOrder.tsx'

const tile: SelectionToOrder = {
  selectionId: 1, location: '客浴', item: '地磚', spec: '霧面灰', trade: '泥作', vendor: '大同建材', leadDays: 14, crewStartsOn: '2027-01-08', orderBy: '2026-12-25', priceUnsigned: false, previouslyItem: '',
}
const paint: SelectionToOrder = { ...tile, selectionId: 2, location: '客廳', item: '乳膠漆', spec: '白', trade: '油漆', vendor: '', leadDays: 0, crewStartsOn: '2027-01-20', orderBy: '' }
const sill: SelectionToOrder = { ...tile, selectionId: 3, item: '門檻', spec: '人造石', priceUnsigned: true }

type Call = { method: string; url: string; body: unknown }

function stubApi(data: SelectionOrders, failure?: string) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ method, url: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (method === 'PUT' && String(input).endsWith('/selection-crew-supplied')) {
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      const refused = method === 'POST' && failure
      const body = refused ? { error: 'wrong_state', message: failure } : method === 'GET' ? data : { orders: [] }
      return Promise.resolve(new Response(JSON.stringify(body), { status: refused ? 409 : 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function open(path = '/cases/7?tab=selections') {
  const onChanged = vi.fn()
  render(
    <MemoryRouter initialEntries={[path]}>
      <SelectionsToOrder caseId={7} refresh={0} onChanged={onChanged} />
    </MemoryRouter>,
  )
  return onChanged
}

const box = (name: RegExp) => screen.getByRole('checkbox', { name })

describe('SelectionsToOrder', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T02:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('stays away when every confirmed selection is ordered', async () => {
    const calls = stubApi({ toOrder: [], crewSupplied: [] })
    open()
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('opens grouped by vendor, asks what an unticked item means, and creates everything in one request', async () => {
    const calls = stubApi({ toOrder: [tile, sill, paint], crewSupplied: [] })
    const onChanged = open()
    expect(await screen.findByText('最早 12/25（五）前要訂')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '一次下訂' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['大同建材', '還不知道廠商'])
    expect(box(/地磚/)).toBeChecked()
    expect(box(/門檻/)).not.toBeChecked()
    expect(screen.getByText('價差還沒簽，簽好再訂比較保險')).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: '不訂的原因：客浴・門檻' })).getByRole('button', { name: '之後再訂' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '建立 2 筆下訂' })).toBeEnabled()

    fireEvent.click(box(/乳膠漆/))
    expect(within(screen.getByRole('group', { name: '不訂的原因：客廳・乳膠漆' })).getByRole('button', { name: '師傅自備' })).toHaveAttribute('aria-pressed', 'true')
    const note = screen.getByRole('textbox', { name: '數量／備註：客浴・地磚' })
    expect(note).toHaveValue('客浴')
    fireEvent.change(note, { target: { value: '客浴、40 箱' } })
    fireEvent.click(screen.getByRole('button', { name: '建立 1 筆下訂，1 項師傅自備' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(true))
    const posted = calls.filter((c) => c.method === 'POST')
    expect(posted).toHaveLength(1)
    expect(posted[0].url).toMatch(/\/cases\/7\/selection-orders$/)
    expect(posted[0].body).toEqual({ orders: [{ selectionId: 1, vendor: '大同建材', note: '客浴、40 箱' }], crewSupplied: [2] })
  })

  it('fills in a missing lead time on the spot, together with the typed vendor', async () => {
    const calls = stubApi({ toOrder: [paint], crewSupplied: [] })
    open('/cases/7?tab=selections#selections-to-order')
    fireEvent.change(await screen.findByLabelText('廠商：客廳・乳膠漆'), { target: { value: '得利' } })
    fireEvent.click(screen.getByRole('button', { name: '填交期：客廳・乳膠漆' }))
    fireEvent.click(screen.getByRole('button', { name: '存交期' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('請填 1 到 365 天')
    fireEvent.change(screen.getByLabelText(/^平常訂了幾天會到/), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: '存交期' }))
    await waitFor(() => expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2))
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ url: expect.stringMatching(/\/selections\/2\/lead-days$/), body: { leadDays: 7, vendor: '得利' } })
  })

  it('keeps the list open and says why when the client just changed the selection', async () => {
    stubApi({ toOrder: [tile], crewSupplied: [] }, '業主剛改了選材，請重新整理再下訂')
    const onChanged = open('/cases/7#selections-to-order')
    fireEvent.click(await screen.findByRole('button', { name: '建立 1 筆下訂' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('業主剛改了選材')
    expect(onChanged).not.toHaveBeenCalled()
    expect(box(/地磚/)).toBeChecked()
  })

  it('lets the designer take back 師傅自備', async () => {
    const calls = stubApi({ toOrder: [], crewSupplied: [paint] })
    const onChanged = open()
    fireEvent.click(await screen.findByText('師傅自備 1 項'))
    fireEvent.click(screen.getByRole('button', { name: '改成要訂：客廳・乳膠漆' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(false))
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ url: expect.stringMatching(/\/cases\/7\/selection-crew-supplied$/), body: { selectionIds: [2], supplied: false } })
  })
})
