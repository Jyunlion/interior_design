import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteVisit } from '../api/types.ts'
import { stubLocks } from '../test/locks.ts'
import SiteVisitPage from './SiteVisitPage.tsx'

const visit: SiteVisit = {
  caseName: '林宅',
  day: '2026-12-23',
  crews: [{ id: 1, trade: '水電', crewName: '阿明', entersOn: '2026-12-20', standards: ['水平一致'] }],
  photos: [{ assignmentId: 1, trade: '水電', coveredBy: { trade: '木作', entersOn: '2026-12-23' }, items: [{ id: 11, name: '冷熱水管' }] }],
  spots: [],
  defects: [],
  issues: [],
  measures: [],
  items: [],
  todos: [{ id: 6, title: '確認保護板', dueOn: '2026-12-23', done: false }],
}

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubVisit(body: unknown, status = 200) {
  const sent: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method && init.method !== 'GET') {
        sent.push(`${init.method} ${url} ${String(init.body)}`)
        return Promise.resolve(answer({}))
      }
      return Promise.resolve(url.endsWith('/site-visit') ? answer(body, status) : answer([]))
    }),
  )
  return sent
}

function LogForm() {
  return <p>{JSON.stringify(useLocation().state)}</p>
}

function open(caseId: number) {
  return render(
    <MemoryRouter initialEntries={[`/cases/${caseId}/site-visit`]}>
      <Routes>
        <Route path="/cases/:caseId/site-visit" element={<SiteVisitPage />} />
        <Route path="/cases/:caseId/site-logs/new" element={<LogForm />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SiteVisitPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-23T02:00:00Z'))
    stubLocks()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    localStorage.clear()
  })

  it('勾了重開還在，自己的待辦真的完成', async () => {
    const sent = stubVisit(visit)
    const page = open(71)
    fireEvent.click(await screen.findByRole('checkbox', { name: /水平一致/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /確認保護板/ }))
    await waitFor(() => expect(sent.join()).toContain('/api/todos/6'))
    page.unmount()
    open(71)
    expect(await screen.findByRole('checkbox', { name: /水平一致/ })).toBeChecked()
  })

  it('要蓋住的還沒拍，寫日誌前先說', async () => {
    stubVisit(visit)
    open(72)
    fireEvent.click(await screen.findByRole('checkbox', { name: /水平一致/ }))
    fireEvent.click(screen.getByRole('button', { name: '寫進日誌' }))
    expect(screen.getByRole('alert')).toHaveTextContent('冷熱水管還沒拍，木作今天就蓋住了。')
    fireEvent.click(screen.getByRole('button', { name: '先去拍' }))
    expect(screen.getByRole('status')).toHaveTextContent('離開前還差 2 件')
    expect(screen.queryByRole('checkbox', { name: /水平一致/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '寫進日誌' }))
    fireEvent.click(screen.getByRole('button', { name: '照樣寫日誌' }))
    expect(await screen.findByText('{"siteVisit":{"lines":["今天到工地看了水電：水平一致。"],"leftOut":false}}')).toBeInTheDocument()
  })

  it('沒排拍照清單的工種，按一下就有得拍', async () => {
    stubVisit({ ...visit, photos: [], photoIdeas: [{ trade: '拆除', items: [{ name: '拆完現況' }] }] })
    open(76)
    fireEvent.click(await screen.findByRole('button', { name: '用這份清單' }))
    expect(screen.getByLabelText('拍：拆完現況')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /完工就有前後對照/ })).toHaveLength(1)
  })

  it('沒有要看的、已封存、讀不到，各有各的話', async () => {
    stubVisit({ ...visit, crews: [], photos: [], todos: [] })
    open(73).unmount()
    open(73)
    expect(await screen.findByText(/今天這裡沒有要看的/)).toBeInTheDocument()
    stubVisit({ ...visit, archived: true })
    open(74)
    expect(await screen.findByText(/已經封存/)).toBeInTheDocument()
    stubVisit({ error: '壞了' }, 500)
    open(75)
    expect(await screen.findByText(/清單讀不到/)).toBeInTheDocument()
  })
})
