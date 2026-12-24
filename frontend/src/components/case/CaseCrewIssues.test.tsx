import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewIssue } from '../../api/types.ts'
import CaseCrewIssues from './CaseCrewIssues.tsx'

const open: CrewIssue = {
  id: 4,
  caseId: 7,
  crewAssignmentId: 9,
  trade: '水電',
  crewName: '阿明',
  reporter: '阿明',
  description: '浴室牆內漏水',
  waiting: true,
  status: 'open',
  reply: '',
  todoId: null,
  todoDone: false,
  changeOrderId: null,
  changeOrderNumber: 0,
  changeOrderStatus: '',
  createdAt: '2026-12-13T02:00:00Z',
  handledAt: null,
  lineSentAt: null,
  photoIds: [5],
}

const withdrawn: CrewIssue = { ...open, id: 3, description: '看錯圖', status: 'withdrawn', photoIds: [] }

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubApi(issues: CrewIssue[], handled: Partial<CrewIssue> = {}) {
  const calls: { url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/cases/7/crew-issues')) {
        return json(issues)
      }
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return url.endsWith('/link') ? json({ token: 'crewtoken' }) : json({ ...open, status: 'handled', ...handled })
    }),
  )
  return calls
}

async function choose(label: string) {
  fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: label }))
}

function renderIssues(props: { onChanged?: () => void; onTodosAdded?: () => void } = {}) {
  return render(
    <MemoryRouter>
      <CaseCrewIssues caseId={7} {...props} />
    </MemoryRouter>,
  )
}

describe('CaseCrewIssues', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing when no crew reported a problem', async () => {
    stubApi([])
    const { container } = renderIssues()
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('shows open reports first and folds the withdrawn one without actions', async () => {
    stubApi([open, withdrawn])
    renderIssues()
    expect(await screen.findAllByText('水電・阿明')).toHaveLength(2)
    expect(screen.getByText('（1 件待處理）')).toBeInTheDocument()
    expect(screen.getByText('停下來等你')).toBeInTheDocument()
    expect(screen.getByText('已處理 1 件')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '回覆師傅' })).toHaveLength(1)
  })

  it('saves a reply, then offers to send it on LINE', async () => {
    const calls = stubApi([open], { reply: '往左移 10 公分' })
    const onChanged = vi.fn()
    renderIssues({ onChanged })
    fireEvent.click(await screen.findByRole('button', { name: '回覆師傅' }))
    fireEvent.click(screen.getByRole('button', { name: '存回覆' }))
    expect(screen.getByText('請寫給師傅的回覆')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('回覆師傅'), { target: { value: '往左移 10 公分' } })
    fireEvent.click(screen.getByRole('button', { name: '存回覆' }))
    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    expect(calls).toEqual([
      { url: '/api/crew-issues/4/reply', body: { reply: '往左移 10 公分' } },
      { url: '/api/schedule/9/link', body: undefined },
    ])
    expect(screen.getByText('已回覆：往左移 10 公分')).toBeInTheDocument()
    expect(onChanged).toHaveBeenCalled()
  })

  it('links to the change-order draft it created and stops offering another', async () => {
    const calls = stubApi([open], { changeOrderId: 21, changeOrderNumber: 2, changeOrderStatus: 'draft' })
    renderIssues()
    await choose('轉成變更單草稿')
    expect(await screen.findByText('變更單 #2：草稿還沒傳給業主')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看變更單' })).toHaveAttribute('href', '/change-orders/21')
    expect(calls[0].url).toBe('/api/crew-issues/4/change-order')
    fireEvent.click(await screen.findByRole('button', { name: '完成' }))
    fireEvent.click(screen.getByRole('button', { name: /^更多/ }))
    expect(screen.queryByRole('menuitem', { name: '轉成變更單草稿' })).toBeNull()
  })

  it('keeps an unsent draft and an untold decision out of the collapsed list', async () => {
    const draft: CrewIssue = { ...open, status: 'handled', changeOrderId: 21, changeOrderNumber: 2, changeOrderStatus: 'draft' }
    const untold: CrewIssue = { ...draft, id: 5, description: '插座位置', changeOrderId: 22, changeOrderStatus: 'approved', resultUntold: true }
    const told: CrewIssue = { ...untold, id: 6, resultUntold: false }
    const parked: CrewIssue = { ...draft, id: 7, changeOrderParked: true }
    const calls = stubApi([draft, untold, told, parked], { ...untold, resultUntold: false })
    renderIssues()
    expect(await screen.findByText('（2 件待處理）')).toBeInTheDocument()
    expect(screen.getByText('草稿還沒傳')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下一件問題' }))
    expect(screen.getByText('還沒告訴師傅')).toBeInTheDocument()
    expect(screen.getByText('已處理 2 件')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /^更多/ })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: '不用通知' }))
    expect(await screen.findByText('（1 件待處理）')).toBeInTheDocument()
    expect(calls[0].url).toBe('/api/crew-issues/5/dismiss-result')
  })

  it('shows one report at a time, the crew standing still first, and goes on to the next once one is answered', async () => {
    const calm: CrewIssue = { ...open, id: 8, description: '門框色號要用哪個', waiting: false }
    stubApi([calm, open], { reply: '往左移 10 公分' })
    renderIssues()
    expect(await screen.findByText('浴室牆內漏水')).toBeInTheDocument()
    expect(screen.queryByText('門框色號要用哪個')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '回覆師傅' }))
    fireEvent.change(screen.getByLabelText('回覆師傅'), { target: { value: '往左移 10 公分' } })
    fireEvent.click(screen.getByRole('button', { name: '存回覆' }))
    fireEvent.click(await screen.findByRole('button', { name: '下一件 ›' }))
    expect(screen.getByText('門框色號要用哪個')).toBeInTheDocument()
    expect(screen.getByText('（1 件待處理）')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '上一件問題' }))
    expect(screen.getByText('已回覆：往左移 10 公分')).toBeInTheDocument()
  })

  it('refreshes the case todos after turning a report into one', async () => {
    stubApi([open], { todoId: 31 })
    const onTodosAdded = vi.fn()
    renderIssues({ onTodosAdded })
    await choose('轉成待辦')
    expect(await screen.findByText('已加入待辦')).toBeInTheDocument()
    expect(onTodosAdded).toHaveBeenCalledTimes(1)
  })
})
