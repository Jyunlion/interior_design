import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, LaterItem, LaterItems } from '../../api/types.ts'
import LaterItemsCard from './LaterItemsCard.tsx'

const later = (key: string, name: string, amount: number, used?: LaterItem['used']): LaterItem => ({
  key,
  item: { trade: '木作', name, unit: '尺', quantityMilli: 10000, unitPrice: amount / 10, brandModel: '', note: '', space: '主臥' },
  amount,
  taxRate: 5,
  postponedAt: '2026-12-26T03:00:00Z',
  ...(used ? { used } : {}),
})

const caseData = { id: 7, name: '信義區陳宅', clientName: '陳小姐', archivedAt: null, acceptedAt: null, summary: { contractTotal: 0 } } as Case

function show(listed: LaterItems, about: Partial<Case> = {}) {
  const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(new Response(JSON.stringify(init?.method === 'DELETE' ? { ...listed, items: listed.items.slice(1) } : listed), { headers: { 'Content-Type': 'application/json' } })))
  vi.stubGlobal('fetch', fetch)
  const view = render(
    <MemoryRouter>
      <LaterItemsCard caseData={{ ...caseData, ...about }} />
    </MemoryRouter>,
  )
  return { fetch, ...view }
}

describe('LaterItemsCard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('stays away while nothing was postponed', async () => {
    const { container, fetch } = show({ items: [], earlier: [] })
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('counts what still waits and says where the rest went', async () => {
    show({ items: [later('a', '主臥衣櫃', 92000), later('b', '電視牆', 105600, { kind: 'change_order', id: 3, number: 1, caseId: 7, caseName: '信義區陳宅' })], earlier: [] }, { summary: { contractTotal: 995_798 } as Case['summary'] })
    fireEvent.click(await screen.findByText('之後再做'))
    expect(screen.getByText(/^1 項・/)).toHaveTextContent('1 項・NT$ 92,000（未稅）')
    expect(screen.getByRole('link', { name: '已放進變更單 #1' })).toHaveAttribute('href', '/change-orders/3')
    expect(screen.getByRole('link', { name: '開變更單加進來' })).toHaveAttribute('href', '/cases/7/change-orders/new?add=later')
  })

  it('offers a new case for the same client after acceptance', async () => {
    show({ items: [later('a', '主臥衣櫃', 92000)], earlier: [] }, { acceptedAt: '2026-12-20T03:00:00Z', summary: { contractTotal: 995_798 } as Case['summary'] })
    expect(await screen.findByRole('link', { name: '替陳小姐開新案' })).toHaveAttribute('href', '/cases/new?client=7')
    expect(screen.queryByRole('link', { name: '開變更單加進來' })).toBeNull()
  })

  it('shows what the client postponed in an earlier case, without a way to delete it here', async () => {
    show({ items: [], earlier: [{ caseId: 3, caseName: '舊家', items: [later('a', '主臥衣櫃', 92000)] }] })
    const group = within(await screen.findByRole('region', { name: '「舊家」那案說之後再做' }))
    expect(group.getByText('主臥衣櫃')).toBeInTheDocument()
    expect(group.queryByRole('button')).toBeNull()
  })

  it('asks before dropping an item', async () => {
    const { fetch } = show({ items: [later('a', '主臥衣櫃', 92000), later('b', '電視牆', 105600)], earlier: [] })
    fireEvent.click(await screen.findByRole('button', { name: '不做了：主臥衣櫃' }))
    expect(screen.getByText('只會從「之後再做」拿掉，報價不會變。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(screen.queryByText('主臥衣櫃')).toBeNull())
    expect(fetch).toHaveBeenLastCalledWith('/api/cases/7/later-items/a', expect.objectContaining({ method: 'DELETE' }))
    expect(screen.getByText('電視牆')).toBeInTheDocument()
  })
})
