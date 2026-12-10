import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import CatalogPage from './CatalogPage.tsx'

const ceiling: CatalogItem = { id: 1, trade: '木作', name: '平釘天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 3 }

function jsonResponse(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderPage() {
  render(
    <MemoryRouter>
      <CatalogPage />
    </MemoryRouter>,
  )
}

describe('CatalogPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds a new item with a price', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        expect(body).toEqual({ trade: '油漆', name: '全室乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 900 })
        return Promise.resolve(jsonResponse({ ...body, id: 2, useCount: 0 }, 201))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增項目' }))
    fireEvent.change(screen.getByLabelText('工種'), { target: { value: '油漆' } })
    fireEvent.change(screen.getByLabelText('單位'), { target: { value: '坪' } })
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '全室乳膠漆' } })
    fireEvent.change(screen.getByLabelText('單價（NT$）'), { target: { value: '1,2x0' } })
    expect(screen.getByRole('alert').textContent).toContain('整數金額')
    expect((screen.getByRole('button', { name: '加入項目庫' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('單價（NT$）'), { target: { value: '1,200' } })
    fireEvent.change(screen.getByLabelText('成本單價（選填，只有你看得到）'), { target: { value: '900' } })
    fireEvent.click(screen.getByRole('button', { name: '加入項目庫' }))
    expect(await screen.findByText('全室乳膠漆')).toBeTruthy()
  })

  it('updates a price and deletes only after confirming', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return Promise.resolve(jsonResponse({ ...JSON.parse(String(init.body)), id: 1, useCount: 3 }))
      }
      if (init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse(null, 204))
      }
      return Promise.resolve(jsonResponse([ceiling]))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '編輯 平釘天花板' }))
    fireEvent.change(screen.getByLabelText('單價（NT$）'), { target: { value: '4200' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    const row = (await screen.findByText('平釘天花板')).closest('li') as HTMLElement
    expect(within(row).getByText(/4,200/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '編輯 平釘天花板' }))
    fireEvent.click(screen.getByRole('button', { name: '從項目庫刪除' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await screen.findByText(/項目庫還是空的/)
  })
})
