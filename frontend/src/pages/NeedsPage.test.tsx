import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Need, NeedInput } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import NeedsPage from './NeedsPage.tsx'

function showPage(needs: Need[] = []) {
  const added: NeedInput[] = []
  const list = () => ({ needs, awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: ['主臥'], intake: { spaces: '', lifestyle: { ...emptyLifestyle, children: 1, pets: ['cat'] } } })
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        const sent = (JSON.parse(String(init.body)) as { needs: NeedInput[] }).needs
        added.push(...sent)
        needs = [...needs, ...sent.map((need, index) => ({ ...need, id: needs.length + index + 1, clientNote: '', addedByClient: false, status: 'open' as const, skipReason: '', needsReview: false, createdAt: '' }))]
      }
      const body = url.endsWith('/needs') ? list() : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/needs']}>
      <Routes>
        <Route path="/cases/:caseId/needs" element={<NeedsPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return added
}

describe('NeedsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('starts every need as 想要 and keeps the spaces where they were', async () => {
    const added = showPage()
    const form = within(await screen.findByRole('form', { name: '加一項需求' }))
    const spaces = () => within(form.getByRole('group', { name: '空間' })).getAllByRole('button').map((chip) => chip.textContent)
    const before = spaces()
    fireEvent.click(form.getByRole('button', { name: '陽台' }))
    fireEvent.click(form.getByRole('button', { name: '一定要' }))
    fireEvent.change(form.getByLabelText('業主說的需求'), { target: { value: '曬衣桿' } })
    fireEvent.click(form.getByRole('button', { name: '加入清單' }))
    await waitFor(() => expect(form.getByLabelText('業主說的需求')).toHaveValue(''))
    expect(form.getByRole('button', { name: '想要' })).toHaveAttribute('aria-pressed', 'true')
    expect(form.getByRole('button', { name: '陽台' })).toHaveAttribute('aria-pressed', 'true')
    expect(spaces()).toEqual(before)
    fireEvent.change(form.getByLabelText('業主說的需求'), { target: { value: '貓跳台' } })
    fireEvent.click(form.getByRole('button', { name: '加入清單' }))
    await waitFor(() => expect(added.map(({ space, text, priority }) => [space, text, priority])).toEqual([['陽台', '曬衣桿', 'must'], ['陽台', '貓跳台', 'want']]))
  })

  it('brings in who lives there as facts that need no handling', async () => {
    showPage()
    fireEvent.click(await screen.findByRole('button', { name: '從需求調查帶入（2 項）' }))
    fireEvent.click(screen.getByRole('button', { name: '加入 2 項' }))
    const home = within(await screen.findByRole('region', { name: '全室' }))
    expect(home.getAllByText('家裡狀況')).toHaveLength(2)
    expect(home.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText(/家裡狀況 2 項/)).toBeInTheDocument()
    expect(screen.queryByText(/沒處理/)).toBeNull()
    fireEvent.click(home.getByRole('button', { name: /小孩 1 位同住/ }))
    expect(screen.queryByRole('group', { name: /處理狀態/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '修改內容' }))
    expect(home.getByRole('button', { name: '家裡狀況', pressed: true })).toBeInTheDocument()
  })
})
