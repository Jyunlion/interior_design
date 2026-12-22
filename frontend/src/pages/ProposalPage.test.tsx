import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Proposal } from '../api/types.ts'
import ProposalPage from './ProposalPage.tsx'

const draft: Proposal = {
  id: 5, caseId: 1, groupId: 5, version: 1, latestId: 5, title: '設計提案', designerNote: '預算偏緊', status: 'draft', createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z',
  sentAt: null, confirmedAt: null, confirmedBy: '', comment: '', superseded: false,
  options: [{ id: 1, name: '方案 A', description: '', chosen: false, sections: [{ id: 2, name: '客廳', description: '', colors: [], items: [{ id: 3, photoId: 30, title: '', spec: '', reaction: '' }] }] }],
}

type Call = { method: string; url: string; body?: { title: string; options: { name: string; sections: { items: { title: string }[] }[] }[] } }

const calls: Call[] = []

function serve(proposal: Proposal, sendStatus = 200) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (method === 'DELETE') {
      return new Response(null, { status: 204 })
    }
    if (url.endsWith('/send')) {
      return new Response(JSON.stringify({ ...proposal, status: 'sent', sentAt: '2026-12-22T01:00:00Z', shareToken: 'tok' }), { status: sendStatus })
    }
    const body = url.includes('/proposals/') ? proposal : url.endsWith('/cases/1') ? { id: 1, name: '王宅', clientName: '林小姐' } : []
    return new Response(JSON.stringify(body), { status: 200 })
  }))
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/proposals/5']}>
      <Routes>
        <Route path="/proposals/:proposalId" element={<ProposalPage />} />
        <Route path="/cases/:caseId" element={<p>案件頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const updates = () => calls.filter((call) => call.method === 'PUT')

describe('ProposalPage', () => {
  beforeEach(() => {
    calls.length = 0
  })
  afterEach(() => vi.unstubAllGlobals())

  it('saves the latest edits before sending and then shows the link', async () => {
    serve(draft)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '客廳照片 1：加說明' }))
    fireEvent.change(screen.getByLabelText('品名（選填）'), { target: { value: '布沙發' } })
    fireEvent.click(screen.getByRole('button', { name: '複製成新方案' }))
    expect(screen.getByRole('button', { name: '方案 B' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(updates()).toHaveLength(1)
    expect(updates()[0].body?.options.map((option) => [option.name, option.sections[0].items[0].title])).toEqual([['方案 A', '布沙發'], ['方案 B', '布沙發']])
    expect(calls.findIndex((call) => call.method === 'PUT')).toBeLessThan(calls.findIndex((call) => call.url.endsWith('/send')))
  })

  it('refuses to send an option without content and opens it', async () => {
    serve(draft)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '空白方案' }))
    fireEvent.click(screen.getByRole('button', { name: '方案 A' }))
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByText(/「方案 B」還沒有內容/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '方案 B' })).toHaveAttribute('aria-pressed', 'true')
    expect(calls.some((call) => call.url.endsWith('/send'))).toBe(false)
  })

  it('brings a deleted section back', async () => {
    serve(draft)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '客廳的更多動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '刪除這個區塊' }))
    expect(screen.queryByRole('region', { name: '客廳' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(screen.getByRole('region', { name: '客廳' })).toBeInTheDocument()
  })

  it('deletes a draft without saving it again', async () => {
    serve(draft)
    renderPage()
    fireEvent.change(await screen.findByLabelText('提案名稱'), { target: { value: '改名' } })
    fireEvent.click(screen.getByRole('button', { name: '刪除這一版' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(updates()).toHaveLength(0)
  })

  it('locks an answered version and shows what the client said', async () => {
    serve({ ...draft, status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', confirmedBy: '林小姐', comment: '沙發再淺一點', options: [{ ...draft.options[0], chosen: true }] })
    renderPage()
    expect(await screen.findByText('業主留言：沙發再淺一點')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改成第 2 版' })).toBeInTheDocument()
    expect(screen.queryByLabelText('提案名稱')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '刪除這一版' })).not.toBeInTheDocument()
  })

  it('links an old version to the newest one instead of revising it again', async () => {
    serve({ ...draft, status: 'sent', superseded: true, latestId: 9, shareToken: 'old' })
    renderPage()
    expect(await screen.findByRole('link', { name: /去看最新版/ })).toHaveAttribute('href', '/proposals/9')
    await waitFor(() => expect(screen.queryByRole('button', { name: '改成第 2 版' })).not.toBeInTheDocument())
  })
})
