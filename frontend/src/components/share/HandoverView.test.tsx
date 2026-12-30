import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Handover, HandoverItem } from '../../api/types.ts'
import HandoverView from './HandoverView.tsx'

function item(id: number, name: string, receivedAt: string | null): HandoverItem {
  return { id, caseId: 1, position: id, name, quantity: 2, note: '', photoId: null, receivedAt, createdAt: '2026-12-19T02:00:00Z' }
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('HandoverView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('ticks an item through the link and hides signing until every item is received', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(jsonResponse({ kind: 'handover' })))
    vi.stubGlobal('fetch', fetchMock)
    const onUpdated = vi.fn()
    const handover: Handover = { items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z'), item(2, '遙控器', null)], signedAt: null, signedBy: '', signed: false }
    render(<HandoverView token="tok" handover={handover} onUpdated={onUpdated} />)

    expect(screen.getByRole('region', { name: '共 2 項，已收到 1 項' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認都收到了' })).not.toBeInTheDocument()
    expect(screen.getByText('都勾完，在這裡簽名')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: '遙控器 ×2' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('/api/share/tok/handover-items/2/received')
    expect(JSON.parse(String(init?.body))).toEqual({ received: true, seen: [] })
  })

  it('takes a tap anywhere on the row, and keeps the photo a link of its own', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
    const spare = { ...item(3, '備用壁磚', null), note: '放儲藏室', photoId: 9 }
    render(<HandoverView token="tok" handover={{ items: [item(1, '大門鑰匙', null), spare], signedAt: null, signedBy: '', signed: false }} onUpdated={vi.fn()} />)
    const row = within(screen.getAllByRole('listitem')[1])
    expect(row.getByRole('checkbox', { name: '備用壁磚 ×2' })).toHaveAccessibleDescription('放儲藏室')
    fireEvent.click(row.getByText('放儲藏室'))
    expect(row.getByRole('checkbox')).toBeChecked()
    expect(row.getByRole('img', { name: '備用壁磚 照片' }).closest('label')).toBeNull()
    expect(document.querySelectorAll('.handover-picture')).toHaveLength(1)
  })

  it('brings the signature box into view after the last tick, not when it was already there', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ kind: 'handover' }))))
    const open: Handover = { items: [item(1, '大門鑰匙', null)], signedAt: null, signedBy: '', signed: false }
    const done: Handover = { ...open, items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')] }
    const { rerender, unmount } = render(<HandoverView token="tok" handover={open} onUpdated={() => rerender(<HandoverView token="tok" handover={done} onUpdated={vi.fn()} />)} />)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(await screen.findByRole('button', { name: '我確認都收到了' })).toBeInTheDocument()
    expect(scrolled).toHaveBeenCalled()
    unmount()
    scrolled.mockClear()
    render(<HandoverView token="tok" handover={done} onUpdated={vi.fn()} />)
    expect(scrolled).not.toHaveBeenCalled()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('says what will be here before anything is listed', () => {
    render(<HandoverView token="tok" handover={{ items: [], signedAt: null, signedBy: '', signed: false }} onUpdated={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '還沒有要點交的東西' })).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('shows a tick right away and accepts another tap while the first request is still pending', async () => {
    const resolvers: Array<() => void> = []
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Promise<Response>((resolve) => {
          resolvers.push(() => resolve(jsonResponse({ kind: 'handover' })))
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const handover: Handover = { items: [item(1, '大門鑰匙', null), item(2, '遙控器', null)], signedAt: null, signedBy: '', signed: false }
    render(<HandoverView token="tok" handover={handover} onUpdated={() => undefined} />)

    fireEvent.click(screen.getByRole('checkbox', { name: '大門鑰匙 ×2' }))
    expect(screen.getByRole('checkbox', { name: '大門鑰匙 ×2' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '遙控器 ×2' })).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', { name: '遙控器 ×2' }))
    expect(screen.getByRole('checkbox', { name: '遙控器 ×2' })).toBeChecked()

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    resolvers[0]()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(String(fetchMock.mock.calls[1][0])).toBe('/api/share/tok/handover-items/2/received')
    resolvers[1]()
  })

  it('puts the tick back and shows the error when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: 'x', message: '無法儲存' }), { status: 409, headers: { 'Content-Type': 'application/json' } }))))
    const handover: Handover = { items: [item(1, '大門鑰匙', null)], signedAt: null, signedBy: '', signed: false }
    render(<HandoverView token="tok" handover={handover} onUpdated={() => undefined} />)
    fireEvent.click(screen.getByRole('checkbox', { name: '大門鑰匙 ×2' }))
    expect(await screen.findByText('無法儲存')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '大門鑰匙 ×2' })).not.toBeChecked()
  })

  it('asks for name and signature once everything is received', () => {
    const handover: Handover = { items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')], signedAt: null, signedBy: '', signed: false }
    render(<HandoverView token="tok" handover={handover} onUpdated={() => undefined} />)
    expect(screen.getByRole('button', { name: '我確認都收到了' })).toBeInTheDocument()
    expect(screen.getByLabelText('您的姓名')).toBeInTheDocument()
  })

  it('locks the list after signing', () => {
    const handover: Handover = { items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')], signedAt: '2026-12-19T02:00:00Z', signedBy: '王小姐', signed: true }
    render(<HandoverView token="tok" handover={handover} onUpdated={() => undefined} />)
    expect(screen.getByRole('checkbox', { name: '大門鑰匙 ×2' })).toBeDisabled()
    expect(screen.getByText(/王小姐 已於 .* 簽收以上 1 項/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認都收到了' })).not.toBeInTheDocument()
  })

  it('points the signed client to the progress link for the warranty card and care notes', () => {
    const handover: Handover = { items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')], signedAt: '2026-12-19T02:00:00Z', signedBy: '王小姐', signed: true }
    render(<HandoverView token="tok" handover={handover} progressToken="prog" onUpdated={() => undefined} />)
    expect(screen.getByRole('link', { name: '查看保固卡與保養須知' })).toHaveAttribute('href', '/s/prog#warranty-card-title')
  })

  it('shows no next step before signing or without a progress link', () => {
    const open: Handover = { items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')], signedAt: null, signedBy: '', signed: false }
    const { rerender } = render(<HandoverView token="tok" handover={open} progressToken="prog" onUpdated={() => undefined} />)
    expect(screen.queryByRole('link', { name: '查看保固卡與保養須知' })).not.toBeInTheDocument()
    rerender(<HandoverView token="tok" handover={{ ...open, signedAt: '2026-12-19T02:00:00Z', signedBy: '王小姐' }} onUpdated={() => undefined} />)
    expect(screen.queryByRole('link', { name: '查看保固卡與保養須知' })).not.toBeInTheDocument()
  })

  it('says which retention is still to be paid once the client signed', () => {
    const handover: Handover = { items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')], signedAt: '2026-12-19T03:00:00Z', signedBy: '王小姐', signed: false }
    render(<HandoverView token="tok" handover={handover} heldRetention={{ amount: 25000, months: 12, dueOn: '2027-12-19' }} onUpdated={vi.fn()} />)
    expect(screen.getByText('保留款還沒付').closest('p')).toHaveTextContent('保留款還沒付2027/12/19 起再付NT$ 25,000')
  })
})
