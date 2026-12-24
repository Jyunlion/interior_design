import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { useProgressLink } from '../../lib/useProgressLink.ts'
import SiteLogsTab from './SiteLogsTab.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王先生' } as Case

function LogsTab() {
  return <SiteLogsTab caseData={caseData} progressLink={useProgressLink(caseData.id)} />
}

function Asked() {
  return <p>{useLocation().search}</p>
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('SiteLogsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers this week’s progress as a LINE message', async () => {
    const log = { id: 1, caseId: 7, logDate: todayInTaipei(), summary: '泥作打底', concealedWork: false, photoIds: [], createdAt: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))),
    )
    render(
      <MemoryRouter>
        <LogsTab />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: '本週進度傳 LINE 給業主' })
    const text = new URL(link.getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('王先生您好，「王宅」本週')
    expect(text).toContain('泥作打底')
    expect(screen.queryByRole('link', { name: '下載全部照片（zip）' })).toBeNull()
  })

  it('shows intake photos to the designer without offering them as progress', async () => {
    const copied = { id: 1, caseId: 7, logDate: todayInTaipei(), summary: '新客需求調查附的現況照片（1 張）', concealedWork: false, photoIds: [3], fromIntake: true, createdAt: '' }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [copied] : []))))
    render(
      <MemoryRouter>
        <LogsTab />
      </MemoryRouter>,
    )
    expect(await screen.findByText(copied.summary)).toBeInTheDocument()
    expect(screen.getByText('需求調查附件，不列入業主看的進度')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /本週進度傳 LINE/ })).toBeNull()
  })

  it('scrolls to the log that was just saved', async () => {
    const log = { id: 1, caseId: 7, logDate: '2026-12-21', summary: '泥作打底', concealedWork: false, photoIds: [], createdAt: '' }
    const logs = [log, { ...log, id: 2, logDate: '2026-12-01', summary: '補寫拆除' }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? logs : []))))
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.id)
    }
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=logs#site-log-2']}>
        <LogsTab />
      </MemoryRouter>,
    )
    await screen.findByText('補寫拆除')
    await waitFor(() => expect(scrolled).toEqual(['site-log-2']))
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('opens a site photo in the app and offers to keep photographing that angle', async () => {
    const log = { id: 1, caseId: 7, logDate: '2026-12-21', summary: '泥作打底', concealedWork: false, photoIds: [3, 4], createdAt: '' }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))))
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=logs']}>
        <Routes>
          <Route path="/cases/:caseId" element={<LogsTab />} />
          <Route path="/cases/:caseId/spots/new" element={<Asked />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click((await screen.findAllByRole('img', { name: '2026-12-21 施工照片' }))[1])
    const viewer = await screen.findByRole('dialog', { name: '看大圖' })
    expect(viewer).toHaveTextContent('2／2')
    fireEvent.click(within(viewer).getByRole('button', { name: '之後都從這個角度拍' }))
    expect(await screen.findByText('?photo=4')).toBeInTheDocument()
  })

  it('offers all photos as a zip once logs have photos', async () => {
    const log = { id: 1, caseId: 7, logDate: todayInTaipei(), summary: '泥作打底', concealedWork: false, photoIds: [3], createdAt: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))),
    )
    render(
      <MemoryRouter>
        <LogsTab />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: '下載全部照片（zip）' })
    expect(link).toHaveAttribute('href', `/api/cases/${caseData.id}/photos.zip`)
  })

  it('attaches the progress link and the client’s open items once prepared', async () => {
    const log = { id: 1, caseId: 7, logDate: todayInTaipei(), summary: '泥作打底', concealedWork: false, photoIds: [], createdAt: '' }
    const todos = [{ kind: 'change_order', title: '#2 追加插座', dueOn: '2026-12-15', overdue: false, token: 'co' }]
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/site-logs')) return Promise.resolve(jsonResponse([log]))
      if (url.endsWith('/client-todos')) return Promise.resolve(jsonResponse(todos))
      if (url.endsWith('/progress-link') && init?.method === 'POST') return Promise.resolve(jsonResponse({ token: 'progress-token' }))
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter>
        <LogsTab />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '準備本週進度（含待您處理 1 項）' }))
    const link = await screen.findByRole('link', { name: '本週進度傳 LINE 給業主（含待您處理 1 項）' })
    const text = new URL(link.getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('待您處理（1 項）：\n・變更單 #2 追加插座，請於 12/15（二）前回覆')
    expect(text).toContain(`請點連結查看與確認：${window.location.origin}/s/progress-token`)
    expect(screen.getByRole('button', { name: '傳進度連結' })).toBeInTheDocument()
  })

  it('shows log dates like the rest of the app and hides the auto-filled stop text', async () => {
    const logs = [
      { id: 1, caseId: 7, logDate: '2026-12-20', summary: '今日停工（缺料）', concealedWork: false, photoIds: [], stopReason: 'material', createdAt: '' },
      { id: 2, caseId: 7, logDate: '2026-12-19', summary: '今日停工（天候），颱風', concealedWork: false, photoIds: [], stopReason: 'weather', createdAt: '' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? logs : []))),
    )
    render(
      <MemoryRouter>
        <LogsTab />
      </MemoryRouter>,
    )
    expect(await screen.findByText('2026/12/20')).toBeTruthy()
    expect(screen.getByText('停工：缺料')).toBeTruthy()
    expect(screen.queryByText('今日停工（缺料）')).toBeNull()
    expect(screen.getByText('今日停工（天候），颱風')).toBeTruthy()
    expect(screen.queryByText('2026-12-20')).toBeNull()
  })
})

