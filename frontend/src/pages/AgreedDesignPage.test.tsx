import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgreedDesign } from '../api/types.ts'
import AgreedDesignPage from './AgreedDesignPage.tsx'

const view = { kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐' }, progress: { todos: [{ kind: 'outlets', title: '開關插座表', overdue: false, token: 'outlet-link' }] }, studio: { name: '林設計' } }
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
  it('shows the rooms as pictures with a count, opens the one tapped, and prints them all', async () => {
    const room = (space: string, photoIds: number[] = []) => ({ space, selections: [{ item: '壁磚', spec: '米白', photoIds }], cabinets: [], lights: [], doors: [], aircons: [], outlets: [{ id: 1, addedByClient: false, space, kind: '單插', quantity: 1, heightCm: 110, purpose: '', note: '', clientNote: '靠左' }] })
    show({ spaces: [room('主浴', [12]), room('客浴')], sizes: [], documents: [] })
    const bathroom = await screen.findByRole('region', { name: '主浴' })
    const tile = within(bathroom).getByRole('button', { name: /^主浴/ })
    expect(tile).toHaveTextContent('選材 1・開關插座 1')
    expect(tile.querySelector('img')).toHaveAttribute('src', '/api/share/tok/photos/12?size=thumb')
    expect(within(screen.getByRole('region', { name: '客浴' })).getByRole('button', { name: /^客浴/ }).querySelector('svg')).not.toBeNull()
    expect(screen.getAllByText('您的備註：靠左').filter((note) => note.closest('[hidden]') === null)).toHaveLength(0)

    fireEvent.click(tile)
    expect(tile).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByText('您的備註：靠左').filter((note) => note.closest('[hidden]') === null)).toHaveLength(1)
    fireEvent.click(tile)

    window.dispatchEvent(new Event('beforeprint'))
    expect(document.querySelectorAll('.agreed-space [hidden]')).toHaveLength(0)
    fireEvent(window, new Event('afterprint'))
    expect(document.querySelectorAll('.agreed-space [hidden]')).toHaveLength(2)
  })

  it('enlarges the photos of a settled selection in the page and leaves a PDF as a link', async () => {
    show({
      spaces: [{ space: '主浴', selections: [{ item: '壁磚', spec: '米白', photoIds: [12, 13] }], cabinets: [], lights: [], doors: [], aircons: [], outlets: [] }],
      sizes: [],
      documents: [{ kind: 'drawings', title: '平面圖', version: 1, documentId: 7, ...signed }],
    })
    fireEvent.click(await screen.findByRole('button', { name: '放大：壁磚 樣品照片 2' }))
    expect(await screen.findByRole('dialog', { name: '看大圖' })).toHaveTextContent('2／2')
    fireEvent.click(screen.getByRole('button', { name: '關閉大圖' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '看大圖' })).toBeNull())
    expect(screen.getByRole('link', { name: '平面圖 第 1 版' })).toHaveAttribute('href', '/api/share/tok/documents/7')
  })

  it('shows only what is settled by room, and lists what is still open apart with a link to act', async () => {
    show({
      spaces: [
        {
          space: '主浴',
          selections: [{ item: '壁磚', spec: '米白', photoIds: [12], surfaces: ['主浴 牆面'] }, { item: '龍頭', spec: '金', photoIds: [], priceOpen: true }],
          cabinets: [],
          lights: [], doors: [], aircons: [],
          outlets: [],
        },
        {
          space: '客廳',
          selections: [],
          cabinets: [],
          lights: [], doors: [], aircons: [],
          outlets: [{ id: 1, addedByClient: false, space: '客廳', kind: '單插', quantity: 1, heightCm: 110, purpose: '免治馬桶', note: '', clientNote: '靠左' }],
        },
      ],
      sizes: [{ name: '冰箱', quantity: 1, size: '70×70×180 cm', plan: 'keep' }],
      documents: [
        { kind: 'outlets', title: '開關插座表', version: 1, reopened: true, ...signed },
        { kind: 'drawings', title: '水電圖', version: 2, documentId: 9, ...signed },
      ],
    })
    const bathroom = await screen.findByRole('region', { name: '主浴' })
    expect(bathroom).toHaveTextContent('米白用在：主浴 牆面')
    expect(bathroom).not.toHaveTextContent('龍頭')
    expect(screen.queryByRole('region', { name: '客廳' })).toBeNull()
    const open = screen.getByRole('region', { name: /^還沒定案的/ })
    expect(open).toHaveTextContent('主浴 龍頭（金）')
    expect(within(open).getByRole('link', { name: /開關插座表/ })).toHaveAttribute('href', '/s/outlet-link')
    expect(screen.getByAltText('壁磚 樣品照片')).toBeInTheDocument()
    expect(screen.getByText('70×70×180 cm')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '已經定案的' })).queryByText(/有新的一版|還沒/)).toBeNull()
    expect(screen.getByRole('link', { name: '水電圖 第 2 版' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '回進度連結' })).toHaveAttribute('href', '/s/tok')
  })

  it('says so when nothing is confirmed yet', async () => {
    show({ spaces: [], sizes: [], documents: [] })
    expect(await screen.findByText('還沒有定案的內容。')).toBeInTheDocument()
  })
})
