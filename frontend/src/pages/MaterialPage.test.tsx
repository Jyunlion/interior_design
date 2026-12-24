import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Material } from '../api/types.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import MaterialPage from './MaterialPage.tsx'
import MaterialsPage from './MaterialsPage.tsx'

const tile: Material = {
  id: 5,
  trade: '泥作',
  name: '地磚',
  spec: '霧面灰',
  vendor: '大同建材',
  vendorContact: '0912-345-678',
  price: 1800,
  unit: '坪',
  note: '',
  photoIds: [9],
  leadDays: 0,
  createdAt: '2026-12-22T00:00:00Z',
  updatedAt: '2026-12-22T00:00:00Z',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(list: Material[]) {
  const sent: { method: string; url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (method !== 'GET') {
        sent.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
        return Promise.resolve(method === 'DELETE' ? jsonResponse(null, 204) : jsonResponse({ ...tile, id: 6 }, 201))
      }
      return Promise.resolve(jsonResponse(url.endsWith('/materials') ? list : list[0]))
    }),
  )
  return sent
}

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/catalog/materials" element={<MaterialsPage />} />
        <Route path="/catalog/materials/new" element={<MaterialPage />} />
        <Route path="/catalog/materials/:materialId" element={<MaterialPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MaterialPage', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('scrollTo', vi.fn())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('explains missing fields next to them, then saves and keeps the vendor for the next one', async () => {
    const sent = stubApi([])
    open('/catalog/materials/new')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByRole('alert').textContent).toBe('請填寫材料名稱')
    fireEvent.change(screen.getByLabelText(/^名稱/), { target: { value: '壁磚' } })
    fireEvent.change(screen.getByLabelText('廠商（選填）'), { target: { value: '小林磁磚' } })
    fireEvent.change(screen.getByLabelText('參考價（NT$，選填）'), { target: { value: '約 900' } })
    fireEvent.click(screen.getByRole('button', { name: '存好再加一個' }))
    expect(screen.getByRole('alert').textContent).toContain('整數金額')
    fireEvent.change(screen.getByLabelText('參考價（NT$，選填）'), { target: { value: '1,200' } })
    fireEvent.change(screen.getByLabelText(/^平常交期/), { target: { value: '兩週' } })
    fireEvent.click(screen.getByRole('button', { name: '存好再加一個' }))
    expect(screen.getByRole('alert').textContent).toBe('交期請填 1 到 365 天')
    expect(sent).toEqual([])
    fireEvent.change(screen.getByLabelText(/^平常交期/), { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: '存好再加一個' }))
    expect(await screen.findByText('已存「壁磚」')).toBeTruthy()
    expect(sent[0]).toMatchObject({ method: 'POST', body: { name: '壁磚', vendor: '小林磁磚', price: 1200, photoIds: [], leadDays: 14 } })
    expect((screen.getByLabelText(/^名稱/) as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('廠商（選填）') as HTMLInputElement).value).toBe('小林磁磚')
  })

  it('keeps the unit and trade when the already picked chip is tapped again', async () => {
    const sent = stubApi([])
    open('/catalog/materials/new')
    fireEvent.click(screen.getByRole('button', { name: '坪' }))
    fireEvent.click(screen.getByRole('button', { name: '泥作' }))
    fireEvent.change(screen.getByLabelText(/^名稱/), { target: { value: '壁磚' } })
    fireEvent.click(screen.getByRole('button', { name: '存好再加一個' }))
    await screen.findByText('已存「壁磚」')
    fireEvent.click(screen.getByRole('button', { name: '坪' }))
    fireEvent.click(screen.getByRole('button', { name: '泥作' }))
    expect(screen.getByRole('button', { name: '坪' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText(/^名稱/), { target: { value: '地磚' } })
    fireEvent.click(screen.getByRole('button', { name: '存好再加一個' }))
    await screen.findByText('已存「地磚」')
    expect(sent[1]).toMatchObject({ body: { name: '地磚', unit: '坪', trade: '泥作' } })
  })

  it('restores an unsaved material after the page reloads', async () => {
    stubApi([])
    localStorage.setItem('materialDraft', JSON.stringify({ trade: '', name: '壁磚', spec: '', vendor: '', vendorContact: '', price: '', unit: '', note: '', photoIds: [3], savedAt: '2026-12-22T02:00:00Z' }))
    open('/catalog/materials/new')
    expect((screen.getByLabelText(/^名稱/) as HTMLInputElement).value).toBe('壁磚')
    fireEvent.click(screen.getByRole('button', { name: '清空重寫' }))
    fireEvent.click(screen.getByRole('button', { name: '確定清空重寫' }))
    expect((screen.getByLabelText(/^名稱/) as HTMLInputElement).value).toBe('')
    await waitFor(() => expect(localStorage.getItem('materialDraft')).toBeNull())
  })

  it('opens a material from the list, offers a call and deletes after a second tap', async () => {
    const sent = stubApi([tile])
    open('/catalog/materials')
    fireEvent.click(await screen.findByRole('link', { name: /地磚/ }))
    expect((await screen.findByRole('link', { name: '撥打' })).getAttribute('href')).toBe('tel:0912345678')
    fireEvent.click(screen.getByRole('button', { name: '從材料庫刪除' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByRole('heading', { name: '材料庫' })).toBeTruthy()
    expect(sent).toEqual([{ method: 'DELETE', url: '/api/materials/5', body: undefined }])
  })
})

describe('materials on a laptop', () => {
  const wood: Material = { ...tile, id: 7, name: '木地板', trade: '木作', photoIds: [] }

  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('scrollBy', vi.fn())
    stubScreenWidth(1280)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('opens a material beside the list, saves it there and stays open', async () => {
    const sent = stubApi([tile, wood])
    open('/catalog/materials')
    fireEvent.click(await screen.findByRole('link', { name: /地磚/ }))
    const panel = await screen.findByRole('region', { name: '地磚' })
    expect(screen.getByRole('link', { name: /木地板/ })).toBeInTheDocument()
    fireEvent.change(within(panel).getByLabelText(/^參考價/), { target: { value: '1900' } })
    fireEvent.click(within(panel).getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toEqual([expect.objectContaining({ method: 'PUT', body: expect.objectContaining({ price: 1900 }) })]))
    expect(screen.getByRole('region', { name: '地磚' })).toBeInTheDocument()
  })

  it('goes from one material to the next with the arrow keys and closes with Esc', async () => {
    stubApi([tile, wood])
    open('/catalog/materials')
    const first = await screen.findByRole('link', { name: /地磚/ })
    fireEvent.click(first)
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(await screen.findByRole('region', { name: '木地板' })).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('region', { name: '木地板' })).toBeNull())
  })

  it('sends a link to one material to the list with that material open', async () => {
    stubApi([tile, wood])
    open('/catalog/materials/7')
    expect(await screen.findByRole('region', { name: '木地板' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /地磚/ })).toBeInTheDocument()
  })
})
