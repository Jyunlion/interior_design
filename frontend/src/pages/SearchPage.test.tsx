import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SearchResults } from '../api/types.ts'
import SearchPage from './SearchPage.tsx'

const asksForAnswers = (url: RequestInfo | URL) => String(url).startsWith('/api/search/answers')

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const found: SearchResults = {
  terms: ['浴室', '漏水'],
  synonyms: [],
  groups: [
    {
      kind: 'site_log',
      more: false,
      hits: [{ id: 5, caseId: 2, caseName: '王公館', archived: true, title: '2026-11-20', snippet: '發現主臥浴室漏水', date: '2026-11-20', parentId: 0, version: 0, status: '', amount: 0 }],
    },
    {
      kind: 'crew',
      more: true,
      hits: [{ id: 9, caseId: 0, caseName: '', archived: false, title: '陳師傅', snippet: '專修浴室漏水', date: '2026-12-01', parentId: 0, version: 0, status: '', amount: 0 }],
    },
  ],
}

function CurrentPath() {
  const location = useLocation()
  return <p data-testid="path">{location.pathname + location.search}</p>
}

describe('SearchPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('searches once and never pulls the reader back after a result is opened', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      requests.push(String(input))
      return Promise.resolve(jsonResponse(asksForAnswers(input) ? { answers: [] } : found))
    }))
    render(
      <MemoryRouter initialEntries={['/search?q=%E6%B5%B4%E5%AE%A4%20%E6%BC%8F%E6%B0%B4']}>
        <CurrentPath />
        <Routes>
          <Route path="/search" element={<SearchPage />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>,
    )
    const logs = await screen.findByRole('region', { name: '施工日誌' })
    await new Promise((resolve) => window.setTimeout(resolve, 400))
    expect(requests).toHaveLength(2)
    fireEvent.click(within(logs).getByRole('link'))
    await new Promise((resolve) => window.setTimeout(resolve, 400))
    expect(screen.getByTestId('path')).toHaveTextContent('/cases/2/site-logs/5/edit')
  })

  it.each([
    { q: '範例', made: false, offered: true },
    { q: '怎麼用 教學', made: false, offered: true },
    { q: '範例', made: true, offered: false },
    { q: '浴室', made: false, offered: false },
  ])('offers the sample case for $q (already made: $made): $offered', async ({ q, made, offered }) => {
    const hit = { id: 9, caseId: 9, caseName: '', archived: false, title: '範例・信義區 28 坪老屋翻新', snippet: '', date: '', parentId: 0, version: 0, status: '', amount: 0 }
    const results = { terms: [q], synonyms: [], groups: made ? [{ kind: 'case', more: false, hits: [hit] }] : [] }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(asksForAnswers(input) ? { answers: [] } : results))))
    render(
      <MemoryRouter initialEntries={[`/search?q=${encodeURIComponent(q)}`]}>
        <SearchPage />
      </MemoryRouter>,
    )
    await screen.findByText(made ? /信義區 28 坪/ : new RegExp(`${offered ? '其他紀錄裡沒有' : '找不到符合'}「${q}」`))
    expect(screen.queryAllByRole('button', { name: '看範例案件' })).toHaveLength(offered ? 1 : 0)
  })

  it('debounces typing, groups results, highlights terms and links to each record', async () => {
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        requests.push(String(input))
        return Promise.resolve(jsonResponse(asksForAnswers(input) ? { answers: [] } : String(input).includes('%E6%B2%92') ? { terms: ['沒有'], groups: [] } : found))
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
    expect(requests).toEqual(['/api/search/answers?q=%E6%B5%B4%E5%AE%A4%20%E6%BC%8F%E6%B0%B4', '/api/search?q=%E6%B5%B4%E5%AE%A4%20%E6%BC%8F%E6%B0%B4'])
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
    expect(screen.getByPlaceholderText(/王公館 主臥/)).toBeInTheDocument()
  })

  it('runs the search from the q parameter', async () => {
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => Promise.resolve(jsonResponse(asksForAnswers(url) ? { answers: [] } : found))))
    render(
      <MemoryRouter initialEntries={['/search?q=浴室']}>
        <SearchPage />
      </MemoryRouter>,
    )
    expect(screen.getByLabelText('搜尋所有紀錄')).toHaveValue('浴室')
    expect(await screen.findByRole('region', { name: '施工日誌' })).toBeInTheDocument()
  })

  it('lists quote items and selections and says which synonyms were also searched', async () => {
    const withSynonyms: SearchResults = {
      terms: ['漏水'],
      synonyms: ['滲水', '漏雨'],
      groups: [
        {
          kind: 'quote_item',
          more: false,
          hits: [{ id: 31, caseId: 2, caseName: '王公館', archived: false, title: '陽台防水', snippet: '外牆滲水處理', date: '2026-11-02', parentId: 12, version: 2, status: 'confirmed', amount: 0 }],
        },
        {
          kind: 'selection',
          more: false,
          hits: [{ id: 40, caseId: 2, caseName: '王公館', archived: false, title: '客浴 壁磚', snippet: '防漏水收邊', date: '2026-11-03', parentId: 0, version: 0, status: 'draft', amount: 0 }],
        },
      ],
    }
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => Promise.resolve(jsonResponse(asksForAnswers(url) ? { answers: [] } : withSynonyms))))
    render(
      <MemoryRouter initialEntries={['/search?q=漏水']}>
        <SearchPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('也找了：滲水、漏雨')).toBeInTheDocument()
    const quoteItems = screen.getByRole('region', { name: '報價項目' })
    const quoteLink = within(quoteItems).getByRole('link')
    expect(quoteLink).toHaveAttribute('href', '/quotes/12?case=2')
    expect(within(quoteLink).getByText(/報價第 2 版・業主已確認/)).toBeInTheDocument()
    expect(Array.from(quoteLink.querySelectorAll('mark')).map((mark) => mark.textContent)).toEqual(['滲水'])
    const selections = screen.getByRole('region', { name: '選材' })
    const selectionLink = within(selections).getByRole('link')
    expect(selectionLink).toHaveAttribute('href', '/cases/2?tab=selections#selection-40')
    expect(within(selectionLink).getByText(/待確認/)).toBeInTheDocument()
  })

  it('lists expenses with their case, date and amount and opens the expenses tab', async () => {
    const expenses: SearchResults = {
      terms: ['林小姐', '阿明'],
      synonyms: [],
      groups: [
        {
          kind: 'expense',
          more: false,
          hits: [{ id: 51, caseId: 4, caseName: '林公館', archived: false, title: '王大明', snippet: '水電', date: '2026-12-03', parentId: 0, version: 0, status: '', amount: 12000 }],
        },
      ],
    }
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => Promise.resolve(jsonResponse(asksForAnswers(url) ? { answers: [] } : expenses))))
    render(
      <MemoryRouter initialEntries={['/search?q=林小姐 阿明']}>
        <SearchPage />
      </MemoryRouter>,
    )
    const group = await screen.findByRole('region', { name: '支出' })
    const link = within(group).getByRole('link')
    expect(link).toHaveAttribute('href', '/cases/4?tab=expenses')
    expect(within(link).getByText('王大明')).toBeInTheDocument()
    expect(within(link).getByText('林公館・2026-12-03・NT$ 12,000')).toBeInTheDocument()
  })

  it('lists deposits, crew requests, client appointments and measurements and opens the screen that shows them', async () => {
    const hit = { archived: false, snippet: '', parentId: 0, version: 0, amount: 0 }
    const found: SearchResults = {
      terms: ['王公館'],
      synonyms: [],
      groups: [
        { kind: 'deposit', more: false, hits: [{ ...hit, id: 61, caseId: 5, caseName: '王公館', title: '管委會', snippet: '裝修保證金', date: '2026-11-20', status: 'refunded', amount: 30000 }] },
        { kind: 'crew_request', more: false, hits: [{ ...hit, id: 62, caseId: 5, caseName: '王公館', title: 'PVC 管 20 支', date: '2026-12-13', status: 'open' }] },
        { kind: 'appointment', more: false, hits: [{ ...hit, id: 63, caseId: 5, caseName: '王公館', title: '選磁磚', date: '2026-12-20', status: 'reschedule' }] },
        { kind: 'measurement', more: false, hits: [{ ...hit, id: 64, caseId: 5, caseName: '王公館', title: '主臥', snippet: '含衣櫃', date: '', status: '' }] },
      ],
    }
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => Promise.resolve(jsonResponse(asksForAnswers(url) ? { answers: [] } : found))))
    render(
      <MemoryRouter initialEntries={['/search?q=王公館']}>
        <SearchPage />
      </MemoryRouter>,
    )
    const deposit = within(await screen.findByRole('region', { name: '押金' })).getByRole('link')
    expect(deposit).toHaveAttribute('href', '/cases/5?tab=deposits')
    expect(deposit).toHaveTextContent('王公館・2026-11-20・NT$ 30,000・已退回')
    const request = within(screen.getByRole('region', { name: '師傅叫料' })).getByRole('link')
    expect(request).toHaveAttribute('href', '/cases/5?tab=logs')
    expect(request).toHaveTextContent('王公館・2026-12-13・待處理')
    const appointment = within(screen.getByRole('region', { name: '業主到場行程' })).getByRole('link')
    expect(appointment).toHaveAttribute('href', '/cases/5?tab=schedule')
    expect(appointment).toHaveTextContent('王公館・2026-12-20・業主想改時間')
    const measurement = within(screen.getByRole('region', { name: '丈量尺寸' })).getByRole('link')
    expect(measurement).toHaveAttribute('href', `/cases/5/spaces/${encodeURIComponent('主臥')}`)
    expect(measurement).toHaveTextContent('主臥含衣櫃王公館')
  })

  it('finds a feature by name, apart from the records', async () => {
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => Promise.resolve(jsonResponse(asksForAnswers(url) ? { answers: [] } : { terms: ['作品集'], synonyms: [], groups: [] }))))
    render(
      <MemoryRouter initialEntries={['/search?q=作品集']}>
        <SearchPage />
      </MemoryRouter>,
    )
    expect(within(screen.getByRole('region', { name: '功能' })).getByRole('link', { name: '作品集' })).toHaveAttribute('href', '/catalog/portfolio')
    expect(await screen.findByText('其他紀錄裡沒有「作品集」。')).toBeInTheDocument()
  })

  it('opens a feature that lives in a case after asking which case', async () => {
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => Promise.resolve(jsonResponse(asksForAnswers(url) ? { answers: [] } : String(url).includes('/search') ? { terms: ['鄰居'], synonyms: [], groups: [] } : [{ id: 7, name: '王宅', clientName: '王小姐', summary: {} }]))))
    render(
      <MemoryRouter initialEntries={['/search?q=鄰居']}>
        <CurrentPath />
        <Routes>
          <Route path="/search" element={<SearchPage />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>,
    )
    const inCase = await screen.findByRole('region', { name: '案件裡的功能' })
    fireEvent.click(within(inCase).getByRole('button', { name: /給鄰居的施工公告/ }))
    fireEvent.click(await within(screen.getByRole('dialog', { name: '給鄰居的施工公告：哪一案' })).findByRole('button', { name: /王宅/ }))
    expect(screen.getByTestId('path')).toHaveTextContent('/cases/7/notice')
  })
})
