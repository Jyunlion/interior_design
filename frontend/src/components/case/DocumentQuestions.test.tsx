import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientRequest } from '../../api/types.ts'
import DocumentQuestions from './DocumentQuestions.tsx'

const question: ClientRequest = {
  id: 1, caseId: 7, location: '', description: '可以分四期付嗎？', requester: '何小姐', status: 'received', reply: '', changeOrderId: null,
  createdAt: '2026-12-22T01:00:00Z', resolvedAt: null, photoIds: [], sourceKind: 'quote', sourceId: 4, sourceToken: 'quote-tok',
}
const others: ClientRequest[] = [
  { ...question, id: 2, description: '第一版問的', sourceId: 3 },
  { ...question, id: 3, description: '委託單問的', sourceKind: 'design_agreement' },
  { ...question, id: 4, description: '早就回過', status: 'declined', reply: '好' },
  { ...question, id: 5, description: '想加插座', sourceKind: undefined, sourceId: undefined },
]

function serve() {
  let requests = [question, ...others]
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/client-requests/1/decline')) {
      requests = [{ ...question, status: 'declined', reply: '可以' }, ...others]
      return new Response(JSON.stringify(requests[0]))
    }
    return new Response(JSON.stringify(requests))
  }))
}

describe('DocumentQuestions', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('answers the question of this document in place and offers to send the reply', async () => {
    serve()
    const onChanged = vi.fn()
    render(<MemoryRouter><DocumentQuestions caseId={7} clientName="何小姐" kind="quote" documentId={4} onChanged={onChanged} /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: '業主簽名前的提問' })).toBeInTheDocument()
    expect(await screen.findAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '回覆業主' }))
    fireEvent.change(screen.getByLabelText('回覆業主（會顯示在報價單連結）'), { target: { value: '可以' } })
    fireEvent.click(screen.getByRole('button', { name: '送出回覆' }))
    expect(await screen.findByText('已回覆：可以')).toBeInTheDocument()
    expect(screen.getByText('（已回覆）')).toBeInTheDocument()
    expect(decodeURIComponent(screen.getByRole('link', { name: /LINE/ }).getAttribute('href') ?? '')).toContain('/s/quote-tok')
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('lists the questions about selections with the item each is about', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([question, { ...question, id: 6, location: '客廳・沙發', description: '好清嗎？', sourceKind: 'selections', sourceId: 9 }]))))
    render(<MemoryRouter><DocumentQuestions caseId={7} kind="selections" /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: '業主選之前的提問' })).toBeInTheDocument()
    expect(await screen.findByText('選材的問題：客廳・沙發')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it.each([
    ['drawing_approval', '平面圖', '業主簽名前的提問', '圖面的問題：平面圖', '回覆業主（會顯示在圖面連結）'],
    ['settlement', '', '業主簽名前的提問', '結算單的問題', '回覆業主（會顯示在結算單連結）'],
    ['meeting', '第一次會議', '業主確認前的提問', '會議紀錄的問題：第一次會議', '回覆業主（會顯示在會議紀錄連結）'],
  ] as const)('says which %s a question is about and where the reply shows', async (kind, location, heading, title, label) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([question, { ...question, id: 6, location, sourceKind: kind, sourceId: 9 }]))))
    render(<MemoryRouter><DocumentQuestions caseId={7} kind={kind} /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '回覆業主' }))
    expect(screen.getByLabelText(label)).toBeInTheDocument()
  })

  it('names the version each question is about in the list', async () => {
    serve()
    render(<MemoryRouter><DocumentQuestions caseId={7} kind="quote" versions={[{ id: 4, version: 2 }, { id: 3, version: 1 }]} /></MemoryRouter>)
    expect(await screen.findByText('第 2 版報價單的問題')).toBeInTheDocument()
    expect(screen.getByText('第 1 版報價單的問題')).toBeInTheDocument()
    expect(screen.queryByText('早就回過')).toBeNull()
    expect(screen.queryByText('想加插座')).toBeNull()
  })

  it('keeps the questions asked on the versions this one replaces', async () => {
    serve()
    render(<MemoryRouter><DocumentQuestions caseId={7} kind="quote" documentId={5} replacedIds={[4]} /></MemoryRouter>)
    expect(await screen.findByText('可以分四期付嗎？')).toBeInTheDocument()
    expect(screen.queryByText('第一版問的')).toBeNull()
  })
})
