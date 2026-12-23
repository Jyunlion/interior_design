import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Cabinet } from '../api/types.ts'
import CabinetsPage from './CabinetsPage.tsx'

const shoes: Cabinet = { id: 1, space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '', clientNote: '', addedByClient: false, needsReview: false, createdAt: '' }
const list = { cabinets: [shoes], awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: [] }

function showPage(shown: object = list) {
  const sent: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST' || init?.method === 'PUT') {
        sent.push({ url, body: JSON.parse(String(init.body)) })
      }
      const body = url.includes('/cabinets') ? shown : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/cabinets']}>
      <Routes>
        <Route path="/cases/:caseId/cabinets" element={<CabinetsPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return sent
}

describe('CabinetsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds a cabinet, guessing its form from the height, and keeps the finish for the next one', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加櫃子' }))
    const composer = screen.getByRole('region', { name: '加櫃子' })
    const field = (name: string | RegExp) => within(composer).getByLabelText(name)
    fireEvent.click(within(composer).getByRole('button', { name: '客廳' }))
    fireEvent.change(field('櫃子名稱'), { target: { value: '電視櫃' } })
    fireEvent.change(field('寬（cm）'), { target: { value: '240' } })
    fireEvent.change(field('深（cm）'), { target: { value: '40' } })
    fireEvent.change(field('高（cm）'), { target: { value: '45' } })
    expect(within(composer).getByRole('button', { name: '矮櫃' })).toHaveAttribute('aria-pressed', 'true')
    expect(field('做到天花板（到頂）')).not.toBeChecked()
    fireEvent.change(field('門板或面材'), { target: { value: '木紋' } })
    fireEvent.click(within(composer).getByRole('button', { name: '抽屜' }))
    fireEvent.click(within(composer).getByRole('button', { name: '加入清單' }))
    await waitFor(() => expect(within(composer).getByText('已加入：客廳：電視櫃')).toBeInTheDocument())
    expect(sent).toEqual([{ url: '/api/cases/7/cabinets', body: { cabinets: [{ space: '客廳', name: '電視櫃', kind: '系統櫃', form: '矮櫃', widthCm: 240, depthCm: 40, heightCm: 45, toCeiling: false, door: '木紋', board: '', hardware: '抽屜', interior: '', note: '' }] } }])
    expect(field('櫃子名稱')).toHaveValue('')
    expect(field('寬（cm）')).toHaveValue('')
    expect(field('門板或面材')).toHaveValue('木紋')
  })

  it('refuses a second cabinet with the same name in a space', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加櫃子' }))
    const composer = screen.getByRole('region', { name: '加櫃子' })
    fireEvent.click(within(composer).getByRole('button', { name: '玄關' }))
    fireEvent.change(within(composer).getByLabelText('櫃子名稱'), { target: { value: '鞋櫃' } })
    fireEvent.click(within(composer).getByRole('button', { name: '加入清單' }))
    expect(within(composer).getByText(/這個空間已經有同名的櫃子/)).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('turns a client wish into a cabinet with a kind before saving', async () => {
    const wish = { ...shoes, id: 2, space: '全室', name: '行李櫃', kind: '業主想加', form: '', widthCm: null, depthCm: null, toCeiling: false, addedByClient: true, needsReview: true }
    const sent = showPage({ ...list, cabinets: [wish] })
    fireEvent.click(await screen.findByRole('button', { name: /業主想加的，點開填做法和尺寸/ }))
    fireEvent.click(screen.getByRole('button', { name: '木作' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ url: '/api/cabinets/2', body: { name: '行李櫃', kind: '木作', form: '高櫃', toCeiling: true } })
  })
})
