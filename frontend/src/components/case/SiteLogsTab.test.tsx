import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { useProgressLink } from '../../lib/useProgressLink.ts'
import SiteLogsTab from './SiteLogsTab.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王先生', summary: {} } as Case

function LogsTab() {
  return <SiteLogsTab caseData={caseData} progressLink={useProgressLink(caseData.id)} onShowTab={() => undefined} />
}

function Asked() {
  return <p>{useLocation().search}</p>
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('SiteLogsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('opens the weekly report and tells whether the client saw the last one', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    const summary = { weeklyReport: { lastSentOn: '2026-12-17', opened: true } } as Case['summary']
    render(
      <MemoryRouter>
        <SiteLogsTab caseData={{ ...caseData, summary }} progressLink={{ token: '', shown: false, error: '' } as never} onShowTab={() => undefined} />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: /^準備本週進度/ })
    expect(link).toHaveAttribute('href', '/cases/7/weekly')
    expect(screen.getByText('本週進度上次 12/17（四）傳，業主看過了')).toBeInTheDocument()
  })

  it('marks intake photos as not part of the progress', async () => {
    const copied = { id: 1, caseId: 7, logDate: todayInTaipei(), summary: '新客需求調查附的現況照片（1 張）', concealedWork: false, photoIds: [3], fromIntake: true, createdAt: '' }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [copied] : []))))
    render(
      <MemoryRouter>
        <LogsTab />
      </MemoryRouter>,
    )
    expect(await screen.findByText(copied.summary)).toBeInTheDocument()
    expect(screen.getByText('需求調查附件，不列入業主看的進度')).toBeInTheDocument()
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
    await screen.findByText('泥作打底')
    fireEvent.click(screen.getByRole('button', { name: /^更多/ }))
    const link = await screen.findByRole('link', { name: '下載全部照片（zip）' })
    expect(link).toHaveAttribute('href', `/api/cases/${caseData.id}/photos.zip`)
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
    expect(await screen.findByText('12/20（日）')).toBeTruthy()
    expect(screen.getByText('停工：缺料')).toBeTruthy()
    expect(screen.queryByText('今日停工（缺料）')).toBeNull()
    expect(screen.getByText('今日停工（天候），颱風')).toBeTruthy()
    expect(screen.queryByText('2026-12-20')).toBeNull()
  })

  const sample = { caseId: 7, concealedWork: false, photoIds: [], createdAt: '' }

  function openDiary(logs: unknown[], more: Record<string, unknown> = {}, path = '/cases/7?tab=logs') {
    const answer = (url: string) => (url.endsWith('/site-logs') ? logs : (Object.entries(more).find(([part]) => url.endsWith(part))?.[1] ?? []))
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(answer(String(input))))))
    render(
      <MemoryRouter initialEntries={[path]}>
        <LogsTab />
      </MemoryRouter>,
    )
  }

  it('tells per day who was there and whether the client sees it, and shows many photos after a press', async () => {
    const logs = [
      { ...sample, id: 2, logDate: '2026-12-21', summary: '現場照片', photoIds: [1, 2, 3, 4, 5, 6], crews: ['木作（阿木）2 人'], captions: { 1: '窗邊' } },
      { ...sample, id: 1, logDate: '2026-12-20', summary: '放樣' },
      { ...sample, id: 4, logDate: '2026-12-19', summary: '牆歪了', onlyMe: true },
    ]
    const schedule = [{ id: 3, trade: '泥作', crewName: '', laborDays: [{ workOn: '2026-12-20', workers: 3 }] }]
    openDiary(logs, { '/schedule': schedule, '/appointments': { appointments: [], progressToken: 'tok' } })
    expect(await screen.findByText('在場：木作（阿木）2 人')).toBeInTheDocument()
    expect(await screen.findByText('在場：泥作3 人')).toBeInTheDocument()
    expect(await screen.findAllByText('業主看得到')).toHaveLength(2)
    expect(screen.getAllByText('只給自己看')).toHaveLength(1)
    expect(screen.queryByText('現場照片')).toBeNull()
    expect(screen.getByText('窗邊')).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: '2026-12-21 施工照片' })).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: '＋2，看 2026-12-21 全部 6 張' }))
    expect(screen.getAllByRole('img', { name: '2026-12-21 施工照片' })).toHaveLength(6)
  })

  it('hurries the first day and takes the large photo of a later day only once it is on screen', async () => {
    const watched = new Map<Element, () => void>()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly tell: (entries: { isIntersecting: boolean }[]) => void
        constructor(tell: (entries: { isIntersecting: boolean }[]) => void) {
          this.tell = tell
        }
        observe(element: Element) {
          watched.set(element, () => this.tell([{ isIntersecting: true }]))
        }
        disconnect() {}
      },
    )
    openDiary([
      { ...sample, id: 3, logDate: '2026-12-22', summary: '放樣' },
      { ...sample, id: 2, logDate: '2026-12-21', summary: '泥作打底', photoIds: [1, 2, 3] },
      { ...sample, id: 1, logDate: '2026-12-20', summary: '拆除', photoIds: [4, 5] },
    ])
    const first = await screen.findAllByRole('img', { name: '2026-12-21 施工照片' })
    const later = screen.getAllByRole('img', { name: '2026-12-20 施工照片' })
    const sources = (images: HTMLElement[]) => images.map((image) => image.getAttribute('src'))
    expect(sources(first)).toEqual(['/api/photos/1?size=screen', '/api/photos/2?size=thumb', '/api/photos/3?size=thumb'])
    expect(first.map((image) => [image.getAttribute('loading'), image.getAttribute('fetchpriority')])).toEqual(first.map(() => ['eager', 'high']))
    expect(first.map((image) => image.style.backgroundImage)).toEqual(['url("/api/photos/1?size=thumb")', '', ''])
    expect(sources(later)).toEqual(['/api/photos/4?size=thumb', '/api/photos/5?size=thumb'])
    expect(later.map((image) => [image.getAttribute('loading'), image.getAttribute('fetchpriority'), image.style.backgroundImage])).toEqual(later.map(() => ['lazy', null, '']))
    expect(watched.size).toBe(1)
    act(() => watched.forEach((arrive) => arrive()))
    expect(sources(later)).toEqual(['/api/photos/4?size=screen', '/api/photos/5?size=screen'])
    expect(later[0].style.backgroundImage).toBe('url("/api/photos/4?size=thumb")')
  })

  it('keeps earlier months folded, and search, a date or a link opens the right one', async () => {
    const logs = Array.from({ length: 24 }, (_, index) => ({ ...sample, id: 24 - index, logDate: index < 12 ? `2026-12-${24 - index}` : `2026-11-${30 - index}`, summary: index === 21 ? '拆除清運' : `第 ${24 - index} 篇` }))
    openDiary(logs)
    expect(await screen.findByText('第 24 篇')).toBeInTheDocument()
    expect(screen.queryByText('第 12 篇')).toBeNull()
    fireEvent.change(screen.getByLabelText('跳到日期'), { target: { value: '2026-11-25' } })
    expect(screen.getByText('第 12 篇')).toBeInTheDocument()
    expect(screen.getByText('11/25（三）沒有日誌，停在 11/18（三）')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^2026 年 11 月/ }))
    expect(screen.queryByText('第 12 篇')).toBeNull()
    fireEvent.change(screen.getByLabelText('找日誌'), { target: { value: '拆除' } })
    expect(screen.getByText('找到 1 篇')).toBeInTheDocument()
    expect(screen.getByText('拆除清運')).toBeInTheDocument()
  })

  it('opens the month of the log a link points to', async () => {
    openDiary([{ ...sample, id: 2, logDate: '2026-12-01', summary: '木作' }, { ...sample, id: 1, logDate: '2026-10-01', summary: '拆除' }], {}, '/cases/7?tab=logs#site-log-1')
    expect(await screen.findByText('拆除')).toBeInTheDocument()
  })

  it('opens the neighbour notice from the tools of the site tab', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(
      <MemoryRouter>
        <LogsTab />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
    expect(screen.getByRole('link', { name: /給鄰居的施工公告/ })).toHaveAttribute('href', '/cases/7/notice')
  })
})
