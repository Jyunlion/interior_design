import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SearchResults } from '../api/types.ts'
import SearchPage from './SearchPage.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const found: SearchResults = {
  terms: ['浴室', '漏水'],
  groups: [
    {
      kind: 'site_log',
      more: false,
      hits: [{ id: 5, caseId: 2, caseName: '王公館', archived: true, title: '2026-11-20', snippet: '發現主臥浴室漏水', date: '2026-11-20' }],
    },
    {
      kind: 'crew',
      more: true,
      hits: [{ id: 9, caseId: 0, caseName: '', archived: false, title: '陳師傅', snippet: '專修浴室漏水', date: '2026-12-01' }],
    },
  ],
}

function CurrentPath() {
  const location = useLocation()
  return <p data-testid="path">{location.pathname + location.search}</p>
}

describe('SearchPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('debounces typing, groups results, highlights terms and links to each record', async () => {
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        requests.push(String(input))
        return Promise.resolve(jsonResponse(String(input).includes('%E6%B2%92') ? { terms: ['沒有'], groups: [] } : found))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/search']}>
        <Routes>
          <Route path="/search" element={<><SearchPage /><CurrentPath /></>} />
        </Routes>
      </MemoryRouter>,
    )
    const input = screen.getByLabelText('搜尋所有紀錄')
    fireEvent.change(input, { target: { value: '浴' } })
    fireEvent.change(input, { target: { value: '浴室 漏水 ' } })

    const logs = await screen.findByRole('region', { name: '施工日誌' })
    expect(requests).toEqual(['/api/search?q=%E6%B5%B4%E5%AE%A4%20%E6%BC%8F%E6%B0%B4'])
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/search?q='))
    const link = within(logs).getByRole('link')
    expect(link).toHaveAttribute('href', '/cases/2/site-logs/5/edit')
    expect(within(link).getByText('已封存')).toBeInTheDocument()
    expect(Array.from(link.querySelectorAll('mark')).map((mark) => mark.textContent)).toEqual(['浴室', '漏水'])
    const crews = screen.getByRole('region', { name: '師傅' })
    expect(within(crews).getByRole('link')).toHaveAttribute('href', '/crews/9')
    expect(within(crews).getByText('前 1 筆')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '沒有' } })
    expect(await screen.findByText('找不到符合「沒有」的紀錄。')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '清除' }))
    expect(screen.getByText(/用空白分開多個關鍵字/)).toBeInTheDocument()
  })

  it('runs the search from the q parameter', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(found))))
    render(
      <MemoryRouter initialEntries={['/search?q=浴室']}>
        <SearchPage />
      </MemoryRouter>,
    )
    expect(screen.getByLabelText('搜尋所有紀錄')).toHaveValue('浴室')
    expect(await screen.findByRole('region', { name: '施工日誌' })).toBeInTheDocument()
  })
})
