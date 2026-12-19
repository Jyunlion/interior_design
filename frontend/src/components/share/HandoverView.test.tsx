import { fireEvent, render, screen } from '@testing-library/react'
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

    expect(screen.getByText('共 2 項，已確認收到 1 項')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認都收到了' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: '遙控器 ×2' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('/api/share/tok/handover-items/2/received')
    expect(JSON.parse(String(init?.body))).toEqual({ received: true })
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
})
