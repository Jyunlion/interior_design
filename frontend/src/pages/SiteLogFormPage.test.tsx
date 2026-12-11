import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SiteLogFormPage from './SiteLogFormPage.tsx'

const log = { id: 5, caseId: 7, logDate: '2026-12-08', summary: '浴室放水', concealedWork: false, photoIds: [], createdAt: '' }

function jsonResponse(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderEditPage() {
  render(
    <MemoryRouter initialEntries={['/cases/7/site-logs/5/edit']}>
      <Routes>
        <Route path="/cases/:caseId/site-logs/:logId/edit" element={<SiteLogFormPage />} />
        <Route path="/cases/:caseId" element={<p>案件頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SiteLogFormPage editing', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the log and saves the correction', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PUT') {
        expect(url).toContain('/api/site-logs/5')
        expect(JSON.parse(String(init.body))).toEqual({ logDate: '2026-12-08', summary: '浴室防水', concealedWork: false, photoIds: [] })
        return Promise.resolve(jsonResponse(log))
      }
      return Promise.resolve(jsonResponse(url.endsWith('/site-logs') ? [log] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderEditPage()
    const summary = await screen.findByDisplayValue('浴室放水')
    expect(screen.getByRole('heading', { name: '編輯施工日誌' })).toBeTruthy()
    fireEvent.change(summary, { target: { value: '浴室防水' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText('案件頁')
  })

  it('deletes only after a second confirmation', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse(null, 204))
      }
      return Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderEditPage()
    fireEvent.click(await screen.findByRole('button', { name: '刪除這篇日誌' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await screen.findByText('案件頁')
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true))
  })
})

describe('SiteLogFormPage new log draft', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  function renderNewPage() {
    return render(
      <MemoryRouter initialEntries={['/cases/7/site-logs/new']}>
        <Routes>
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('restores unsaved text after leaving the page and clears it once saved', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ ...log, id: 6 }, 201))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    const first = renderNewPage()
    fireEvent.change(screen.getByLabelText('今日施工內容'), { target: { value: '木工封板' } })
    first.unmount()

    renderNewPage()
    expect(screen.getByDisplayValue('木工封板')).toBeTruthy()
    expect(screen.getByText(/還沒儲存的內容/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText('案件頁')
    expect(localStorage.getItem('siteLogDraft:7')).toBeNull()
  })

  it('starts over when the restored draft is discarded', () => {
    localStorage.setItem(
      'siteLogDraft:7',
      JSON.stringify({ logDate: '2026-12-09', summary: '舊內容', concealedWork: false, photoIds: [], savedAt: '2026-12-09T08:00:00Z' }),
    )
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    renderNewPage()
    fireEvent.click(screen.getByRole('button', { name: '清空重寫' }))
    expect(screen.queryByDisplayValue('舊內容')).toBeNull()
    expect(screen.queryByText(/還沒儲存的內容/)).toBeNull()
    expect(localStorage.getItem('siteLogDraft:7')).toBeNull()
  })

  it('brings a crew done report of that day into a new log', async () => {
    const report = {
      id: 3, caseId: 7, caseName: '王宅', caseAddress: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-12-07', endsOn: '2026-12-08', note: '',
      confirmedAt: null, confirmedBy: '', doneAt: '2026-12-08T09:00:00Z', doneBy: '阿明', doneNote: '管線已試壓', photoIds: [41, 42],
    }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(log, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/schedule') ? [report] : []))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/7/site-logs/new']}>
        <Routes>
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-08' } })
    fireEvent.click(await screen.findByRole('button', { name: '＋ 水電（阿明）完工・2 張照片' }))
    expect(screen.getByLabelText('今日施工內容')).toHaveValue('水電：管線已試壓')
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText('案件頁')
    expect(bodies[0]).toMatchObject({ logDate: '2026-12-08', summary: '水電：管線已試壓', photoIds: [41, 42] })
    localStorage.clear()
  })
})
