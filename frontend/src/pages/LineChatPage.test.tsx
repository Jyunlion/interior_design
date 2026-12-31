import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LineDay } from '../api/types.ts'
import ChangeOrderPage from './ChangeOrderPage.tsx'
import LineChatPage from './LineChatPage.tsx'
import SiteLogFormPage from './SiteLogFormPage.tsx'

const days: LineDay[] = [
  {
    date: '2026-12-09',
    messageCount: 12,
    hasNewMessages: false,
    digest: {
      id: 7,
      caseId: 1,
      digestDate: '2026-12-09',
      status: 'draft',
      source: 'ai',
      messageCount: 12,
      content: {
        progress: ['廚房配管完成'],
        issues: [],
        decisions: ['浴室磁磚改 60x60'],
        todos: ['王師傅明天試水壓'],
        changeCandidates: [{ title: '客廳加嵌燈', reason: '陳小姐提出' }],
        logText: '水電完成廚房配管，明天試水壓。',
      },
      siteLogId: null,
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
  },
  { date: '2026-12-08', messageCount: 3, hasNewMessages: false, digest: null },
]

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/cases/1/line']}>
      <Routes>
        <Route path="/cases/:caseId/line" element={<LineChatPage />} />
        <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
        <Route path="/cases/:caseId/change-orders/new" element={<ChangeOrderPage />} />
        <Route path="/cases/:caseId" element={<p>案件頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LineChatPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the digest and saves it as a site log through the digest endpoint', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/line-digests/7/site-log')) {
        expect(JSON.parse(String(init?.body))).toMatchObject({ logDate: '2026-12-09', summary: '水電完成廚房配管，明天試水壓。' })
        return Promise.resolve(jsonResponse({ id: 3 }, 201))
      }
      return Promise.resolve(jsonResponse(days))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    expect(await screen.findByText('浴室磁磚改 60x60')).toBeInTheDocument()
    expect(screen.getByText('未整理')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '存成施工日誌' }))

    expect(await screen.findByDisplayValue('水電完成廚房配管，明天試水壓。')).toBeInTheDocument()
    expect(screen.getByDisplayValue('2026-12-09')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    expect(await screen.findByText('案件頁')).toBeInTheDocument()
  })

  it('turns a change candidate into a change order draft', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      if (String(input).endsWith('/line-days')) {
        return Promise.resolve(jsonResponse(days))
      }
      return Promise.resolve(jsonResponse({ id: 1, name: '信義區林宅', clientName: '陳小姐' }))
    }))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: '轉成變更單草稿' }))
    expect(await screen.findByDisplayValue('客廳加嵌燈')).toBeInTheDocument()
    expect(screen.getByDisplayValue('陳小姐提出')).toBeInTheDocument()
  })

  it('adds a digest todo to the case todos', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/cases/1/todos')) {
        expect(JSON.parse(String(init?.body))).toEqual({ title: '王師傅明天試水壓', dueOn: '', forClient: false })
        return Promise.resolve(jsonResponse({ id: 9 }, 201))
      }
      return Promise.resolve(jsonResponse(days))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: '加到待辦：王師傅明天試水壓' }))
    expect(await screen.findByText('已加到待辦')).toBeInTheDocument()
  })

  it('says which day the nightly job could not tidy up until trying again works', async () => {
    let failed = true
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST' && String(input).endsWith('/line-days/2026-12-08/digest')) {
        failed = false
        return Promise.resolve(jsonResponse({ ...days[0].digest, id: 8, digestDate: '2026-12-08' }))
      }
      return Promise.resolve(jsonResponse([days[0], { ...days[1], digestFailed: failed }]))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    const message = await screen.findByText('整理失敗，請再試一次')
    const day = within(message.closest('li')!)
    expect(day.getByText('2026-12-08')).toBeInTheDocument()
    fireEvent.click(day.getByRole('button', { name: '整理' }))
    await waitFor(() => expect(screen.queryByText('整理失敗，請再試一次')).toBeNull())
  })

  it('imports pasted chat text', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/line-imports')) {
        expect(JSON.parse(String(init?.body))).toEqual({ chatName: '王師傅', text: '2026/12/09\n09:15\t王師傅\t開工' })
        return Promise.resolve(jsonResponse({ chatName: '王師傅', parsed: 1, imported: 1, duplicates: 0, dates: ['2026-12-09'] }))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    fireEvent.change(await screen.findByLabelText('或貼上對話'), { target: { value: '2026/12/09\n09:15\t王師傅\t開工' } })
    fireEvent.change(screen.getByLabelText('對象名稱（選填）'), { target: { value: '王師傅' } })
    fireEvent.click(screen.getByRole('button', { name: '匯入' }))
    expect(await screen.findByText('已匯入「王師傅」 1 則新訊息，共 1 天')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
  })

  it('reads a UTF-16 export file and refuses files over 10 MB', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/line-imports')) {
        expect(JSON.parse(String(init?.body)).text).toBe('2026/12/09\n09:15\t王師傅\t開工')
        return Promise.resolve(jsonResponse({ chatName: '王師傅', parsed: 1, imported: 1, duplicates: 0, dates: ['2026-12-09'] }))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    const input = await screen.findByLabelText('選聊天記錄檔（.txt）')
    const huge = new File(['x'], 'huge.txt')
    Object.defineProperty(huge, 'size', { value: 10 * 1024 * 1024 + 1 })
    fireEvent.change(input, { target: { files: [huge] } })
    expect(await screen.findByText('聊天記錄超過 10 MB，請分段匯出或只貼需要的日期')).toBeInTheDocument()

    const text = '2026/12/09\n09:15\t王師傅\t開工'
    const utf16 = new Uint16Array([0xfeff, ...Array.from(text, (char) => char.charCodeAt(0))])
    fireEvent.change(input, { target: { files: [new File([utf16], 'chat.txt')] } })
    expect(await screen.findByText('已選取：chat.txt')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '匯入' }))
    expect(await screen.findByText('已匯入「王師傅」 1 則新訊息，共 1 天')).toBeInTheDocument()
  })
})
