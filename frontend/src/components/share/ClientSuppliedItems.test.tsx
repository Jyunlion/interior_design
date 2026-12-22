import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareClientItem } from '../../api/types.ts'
import ClientSuppliedItems from './ClientSuppliedItems.tsx'

const base: ShareClientItem = { id: 1, name: '嵌燈', quantity: 12, specNote: '開孔 9.5 cm', neededBy: '2026-12-16', trade: '水電', status: 'pending', dueSoon: true, overdue: false }

describe('ClientSuppliedItems', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing without items', () => {
    const { container } = render(<ClientSuppliedItems token="t" items={[]} onUpdated={() => undefined} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows deadlines and lets the client report an item delivered', async () => {
    const view = { kind: 'progress' }
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    const onUpdated = vi.fn()
    render(
      <ClientSuppliedItems
        token="tok"
        items={[base, { ...base, id: 2, name: '冰箱', quantity: 1, specNote: '', trade: '', status: 'delivered', dueSoon: false }]}
        onUpdated={onUpdated}
      />,
    )

    const section = screen.getByRole('region', { name: /您自備的物品/ })
    expect(within(section).getByText('還有 1 項沒送到')).toBeInTheDocument()
    expect(within(section).getByText('規格提醒：開孔 9.5 cm')).toBeInTheDocument()
    expect(within(section).getByText('請於 12/16（三）前送到工地（水電進場要用）')).toHaveClass('text-warning')
    expect(within(section).getAllByRole('button')).toHaveLength(2)
    expect(within(section).getByText('✓ 已送到')).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: '我買好了' })).toBeInTheDocument()

    fireEvent.click(within(section).getByRole('button', { name: '已直接送到工地' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(view))
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/share/tok/client-items/1/status')
    expect(JSON.parse(String(init.body))).toEqual({ status: 'delivered' })
  })

  it('drops the delivery deadline wording after acceptance', () => {
    render(<ClientSuppliedItems token="t" accepted items={[{ ...base, neededBy: '', dueSoon: false }]} onUpdated={() => undefined} />)
    expect(screen.getByText('嵌燈 ×12')).toBeInTheDocument()
    expect(screen.queryByText(/期限|前送到/)).toBeNull()
  })

  it('keeps the order stable by needed-by date then id, whatever the status', () => {
    const items = [
      { ...base, id: 3, name: '無日期', neededBy: '' },
      { ...base, id: 2, name: '冰箱', neededBy: '2026-12-20', status: 'delivered' as const },
      { ...base, id: 1, name: '嵌燈', neededBy: '2026-12-20' },
    ]
    render(<ClientSuppliedItems token="t" items={items} onUpdated={() => undefined} />)
    const names = screen.getAllByRole('listitem').map((row) => row.textContent ?? '')
    expect(names[0]).toContain('嵌燈')
    expect(names[1]).toContain('冰箱')
    expect(names[2]).toContain('無日期')
  })

  it('offers one next-step button per stage', () => {
    render(<ClientSuppliedItems token="t" items={[{ ...base, status: 'bought' }]} onUpdated={() => undefined} />)
    expect(screen.getByRole('button', { name: '已送到工地' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '已直接送到工地' })).toBeNull()
  })
})
