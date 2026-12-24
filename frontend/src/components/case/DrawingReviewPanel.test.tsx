import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseDocument, DrawingReview } from '../../api/types.ts'
import DrawingSheetPage from '../../pages/DrawingSheetPage.tsx'

function openSheet() {
  render(
    <MemoryRouter initialEntries={['/cases/7/drawings/1']}>
      <Routes>
        <Route path="/cases/:caseId/drawings/:groupId" element={<DrawingSheetPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function doc(id: number, category: CaseDocument['category'], title: string): CaseDocument {
  return { id, caseId: 7, groupId: id, title, category, version: 1, contentType: 'image/png', size: 1000, note: '', clientVisible: true, createdAt: '2026-12-01T02:00:00Z', latest: true, preview: 'original' }
}

const review: DrawingReview = {
  documentId: 1,
  focus: '',
  summary: '兩房平面圖',
  createdAt: '2026-12-22T02:00:00Z',
  items: [
    { id: 11, todoId: null, audience: 'client', kind: 'confirm', area: '主臥', title: '夜間起身需要扶手嗎？', reason: '需求提到長輩同住' },
    { id: 12, todoId: null, audience: 'self', kind: 'improve', area: '玄關', title: '玄關加一座鞋櫃', reason: '圖上沒有鞋櫃' },
  ],
}

type Reply = { status?: number; body: unknown } | 'offline'

function stubApi({ enabled = true, reviews = [] as DrawingReview[], reviewReply = { body: review } as Reply } = {}) {
  const posts: { url: string; body: unknown }[] = []
  const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init.body)) })
        if (url.endsWith('/review/todos')) {
          return json({ ...review, items: review.items.map((item) => (item.id === 11 ? { ...item, todoId: 5 } : item)) })
        }
        return reviewReply === 'offline' ? Promise.reject(new TypeError('failed')) : json(reviewReply.body, reviewReply.status)
      }
      if (url.endsWith('/drawing-reviews')) {
        return json({ enabled, reviews })
      }
      if (url.endsWith('/cases/7')) {
        return json({ id: 7, name: '陳宅', clientName: '陳先生' })
      }
      if (url.endsWith('/plan-spots')) {
        return json({ drawings: [], spots: [] })
      }
      return json(url.endsWith('/documents') ? [doc(1, 'drawing', '平面圖'), doc(2, 'contract', '合約')] : [])
    }),
  )
  return posts
}

describe('DrawingReviewPanel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('explains what is sent, reviews a drawing and turns picked items into todos and LINE text', async () => {
    const posts = stubApi()
    openSheet()

    const start = await screen.findAllByRole('button', { name: 'AI 檢查這張圖' })
    expect(start).toHaveLength(1)
    fireEvent.click(start[0])
    expect(screen.getByText(/請先遮掉再上傳新版本/)).toBeInTheDocument()
    expect(posts).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('想特別看什麼（選填）'), { target: { value: ' 收納 ' } })
    fireEvent.click(screen.getByRole('button', { name: '送出檢查' }))

    const clientItems = await screen.findByRole('region', { name: '問業主' })
    expect(posts[0]).toEqual({ url: '/api/documents/1/review', body: { focus: '收納' } })
    fireEvent.click(within(clientItems).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: '產生 LINE 文字' }))
    const line = decodeURIComponent(screen.getByRole('link', { name: 'LINE 問業主' }).getAttribute('href') ?? '')
    expect(line).toContain('主臥：夜間起身需要扶手嗎？')
    expect(line).not.toContain('鞋櫃')
    expect(screen.queryByRole('link', { name: 'LINE 問師傅' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '加入待辦（1）' }))
    expect(await screen.findByText(/已加入 1 項待辦/)).toBeInTheDocument()
    expect(posts[1]).toEqual({ url: '/api/documents/1/review/todos', body: { itemIds: [11] } })
    expect(screen.getByRole('button', { name: '加入待辦（0）' })).toBeDisabled()
  })

  it('stays hidden when no Claude key is configured', async () => {
    stubApi({ enabled: false })
    openSheet()
    await screen.findByRole('heading', { name: '平面圖' })
    expect(screen.queryByRole('button', { name: 'AI 檢查這張圖' })).not.toBeInTheDocument()
  })

  it('shows a saved review and keeps it when a new check fails', async () => {
    stubApi({ reviews: [review], reviewReply: { status: 502, body: { error: 'review_failed', message: 'Claude API 額度用完了' } } })
    openSheet()
    expect(await screen.findByText(/AI 檢查結果（2 項）/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新檢查', hidden: true }))
    fireEvent.click(screen.getByRole('button', { name: '送出檢查' }))
    expect(await screen.findByText('Claude API 額度用完了')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByText(/AI 檢查結果（2 項）/)).toBeInTheDocument()
  })

  it('warns against resending when the connection drops', async () => {
    stubApi({ reviewReply: 'offline' })
    openSheet()
    fireEvent.click(await screen.findByRole('button', { name: 'AI 檢查這張圖' }))
    fireEvent.click(screen.getByRole('button', { name: '送出檢查' }))
    expect(await screen.findByText(/先不要重送/)).toBeInTheDocument()
  })
})
