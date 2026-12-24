import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, MaterialOrder, Selection, SelectionToOrder } from '../../api/types.ts'
import SelectionsPanel from './SelectionsPanel.tsx'

const caseData = { id: 7, name: '林宅', address: '', archivedAt: null } as Case

const decided = (id: number, item: string): Selection => ({ id, caseId: 7, location: '客浴', item, spec: `${item}規格`, note: '', trade: '泥作', photoIds: [], status: 'confirmed', confirmedAt: '2026-12-20T02:00:00Z', confirmedBy: '林小姐', createdAt: '' })
const tile: SelectionToOrder = { selectionId: 1, location: '客浴', item: '地磚', spec: '地磚規格', trade: '泥作', vendor: '大同建材', leadDays: 14, crewStartsOn: '2027-01-08', orderBy: '2026-12-25', priceUnsigned: false, previouslyItem: '' }
const placed = { id: 4, caseId: 7, item: '壁磚', vendor: '大同建材', note: '', trade: '泥作', orderedOn: '2026-12-20', expectedOn: '', arrivedOn: '', warnings: [], selectionId: 2 } as unknown as MaterialOrder

function stubApi() {
  let toOrder = [tile]
  const orders = [placed]
  const answer = (path: string, method: string) => {
    if (method === 'POST') {
      toOrder = []
      orders.push({ ...placed, id: 5, item: '地磚', selectionId: 1 })
      return { orders: [] }
    }
    if (path.endsWith('/selections')) {
      return [decided(1, '地磚'), decided(2, '壁磚'), decided(3, '門檻')]
    }
    if (path.endsWith('/selection-orders')) {
      return { toOrder, crewSupplied: [{ ...tile, selectionId: 3, item: '門檻' }] }
    }
    return path.endsWith('/material-orders') ? { orders: [...orders], trades: [] } : path.endsWith('/client-items') ? { items: [], trades: [] } : []
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(new Response(JSON.stringify(answer(new URL(String(input), 'http://localhost').pathname, init?.method ?? 'GET')), { status: 200, headers: { 'Content-Type': 'application/json' } }))),
  )
}

const tileOf = (name: RegExp) => screen.getByRole('link', { name })

describe('SelectionsPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-24T02:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('makes ordering the main action when the day is near, and the wall follows once it is ordered', async () => {
    stubApi()
    render(<SelectionsPanel caseData={caseData} onChanged={() => undefined} />, { wrapper: MemoryRouter })
    const main = await screen.findByRole('button', { name: '一次下訂' })
    expect(main).toHaveClass('button--primary')
    await waitFor(() => expect(tileOf(/壁磚/)).toHaveTextContent('已下訂'))
    expect(tileOf(/地磚/)).toHaveTextContent('已定')
    fireEvent.click(screen.getByRole('button', { name: /1 項該下訂/ }))
    expect(screen.getByText('最早 12/25（五）前要訂')).toBeInTheDocument()

    fireEvent.click(main)
    expect(screen.queryByRole('button', { name: '一次下訂' })).toBeNull()
    fireEvent.click(within(await screen.findByRole('region', { name: '選材下訂' })).getByRole('button', { name: '建立 1 筆下訂' }))
    await waitFor(() => expect(tileOf(/地磚/)).toHaveTextContent('已下訂'))
    expect(screen.queryByRole('region', { name: '選材下訂' })).toBeNull()
    expect(screen.queryByRole('region', { name: '要處理的選材' })).toBeNull()
  })

  it('opens the order list from a link', async () => {
    stubApi()
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections#selections-to-order']}>
        <SelectionsPanel caseData={caseData} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('region', { name: '選材下訂' })).toHaveTextContent('還沒下訂 1 項')
  })

  it('says in the item that the crew brings it, with the way back', async () => {
    stubApi()
    render(<SelectionsPanel caseData={caseData} onChanged={() => undefined} />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('link', { name: /門檻/ }))
    expect(await screen.findByText('師傅自備')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改成要訂：客浴・門檻' })).toBeInTheDocument()
  })
})
