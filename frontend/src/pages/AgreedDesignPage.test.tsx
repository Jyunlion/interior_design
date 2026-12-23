import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgreedDesign } from '../api/types.ts'
import AgreedDesignPage from './AgreedDesignPage.tsx'

const view = { kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐' }, studio: { name: '林設計' } }
const signed = { at: '2026-12-20T02:00:00Z', by: '林小姐' }

function show(agreed: AgreedDesign) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/final') ? agreed : view), { status: 200, headers: { 'Content-Type': 'application/json' } }))),
  )
  render(
    <MemoryRouter initialEntries={['/s/tok/final']}>
      <Routes>
        <Route path="/s/:token/final" element={<AgreedDesignPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('AgreedDesignPage', () => {
  it('shows each room with what was chosen and flags what is being asked again', async () => {
    show({
      spaces: [
        {
          space: '主浴',
          selections: [{ item: '壁磚', spec: '米白', photoIds: [12], priceOpen: true }],
          cabinets: [],
          outlets: [{ id: 1, addedByClient: false, space: '主浴', kind: '單插', quantity: 1, heightCm: 110, purpose: '免治馬桶', note: '', clientNote: '靠左' }],
        },
      ],
      sizes: [{ name: '冰箱', quantity: 1, size: '70×70×180 cm', plan: 'keep' }],
      documents: [
        { kind: 'outlets', title: '開關插座表', version: 1, reopened: true, ...signed },
        { kind: 'drawings', title: '水電圖', version: 2, documentId: 9, ...signed },
      ],
    })
    const bathroom = await screen.findByRole('region', { name: '主浴' })
    expect(bathroom).toHaveTextContent('米白')
    expect(bathroom).toHaveTextContent('價差還沒簽認')
    expect(bathroom).toHaveTextContent('您的備註：靠左')
    expect(screen.getByAltText('壁磚 樣品照片')).toBeInTheDocument()
    expect(screen.getByText('70×70×180 cm')).toBeInTheDocument()
    expect(screen.getAllByText(/有新的一版等您確認/)).toHaveLength(1)
    expect(screen.getByRole('link', { name: '水電圖 第 2 版' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '回進度連結' })).toHaveAttribute('href', '/s/tok')
  })

  it('says so when nothing is confirmed yet', async () => {
    show({ spaces: [], sizes: [], documents: [] })
    expect(await screen.findByText('還沒有您確認過的內容。')).toBeInTheDocument()
  })
})
