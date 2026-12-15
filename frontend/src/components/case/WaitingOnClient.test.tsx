import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseClientTodo } from '../../api/types.ts'
import WaitingOnClient from './WaitingOnClient.tsx'

const caseData = { id: 7, name: '林宅', summary: {} } as Case

function stubTodos(todos: CaseClientTodo[]) {
  const fetchMock = vi.fn((_input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderCard() {
  return render(
    <MemoryRouter>
      <WaitingOnClient caseData={caseData} />
    </MemoryRouter>,
  )
}

describe('WaitingOnClient', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists what the client still has to do, overdue first, linking to designer screens', async () => {
    const fetchMock = stubTodos([
      { kind: 'quote', title: '報價單 第 2 版', amount: 500000, overdue: false, token: 'q', targetId: 11, since: '2026-12-08T02:00:00Z', waitingDays: 3 },
      {
        kind: 'change_order', title: '#1 追加插座', amount: 3000, dueOn: '2026-12-04', overdue: true, token: 'c', targetId: 21,
        since: '2026-12-01T02:00:00Z', waitingDays: 10, openedAt: '2026-12-02T06:30:00Z',
      },
      { kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-15', overdue: false, token: 'p', targetId: 31, since: '2026-12-11T01:00:00Z', waitingDays: 0 },
      { kind: 'selections', title: '選材確認', count: 2, overdue: false, token: 's', targetId: 7, waitingDays: 0 },
      { kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false, token: 'm', targetId: 41, since: '2026-12-01T02:00:00Z', waitingDays: 10 },
      { kind: 'acceptance', title: '完工驗收簽名', overdue: false, token: 'a', targetId: 7, waitingDays: 0 },
      { kind: 'settlement', title: '結算單 第 1 版', amount: 40000, overdue: false, token: 'st', targetId: 51, since: '2026-12-10T02:00:00Z', waitingDays: 1 },
    ])
    renderCard()

    const section = await screen.findByRole('region', { name: /等業主處理/ })
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/cases/7/client-todos')
    const links = within(section).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/change-orders/21',
      '/quotes/11?case=7',
      '/cases/7?tab=payments',
      '/cases/7?tab=selections',
      '/cases/7?tab=meetings',
      '/cases/7?tab=punch',
      '/cases/7/settlement',
    ])
    expect(within(links[0]).getByText('回覆期限 12/4（五）・已逾期').className).toBe('text-danger')
    expect(within(links[0]).getByText('已等 10 天・業主 12/2 14:30 看過')).toBeTruthy()
    expect(within(links[1]).getByText('已等 3 天・業主還沒開連結').className).toBe('text-warning')
    expect(within(links[2]).getByText('今天送出・業主還沒開連結')).toBeTruthy()
    expect(within(links[3]).getByText('2 項待選')).toBeTruthy()
    expect(within(links[6]).getByText('確認結算單')).toBeTruthy()
    expect(within(section).getByText('7')).toBeTruthy()
  })

  it('says until when a quote is valid and that an expired one cannot be signed', async () => {
    stubTodos([
      { kind: 'quote', title: '報價單 第 1 版', amount: 500000, dueOn: '2026-12-31', overdue: true, token: 'q', targetId: 11, since: '2026-12-01T02:00:00Z', waitingDays: 40 },
    ])
    renderCard()
    const section = await screen.findByRole('region', { name: /等業主處理/ })
    expect(within(section).getByText('報價有效至 12/31（四）・已過期，業主不能簽').className).toBe('text-danger')
  })

  it('hides itself when the client has nothing to do', async () => {
    const fetchMock = stubTodos([])
    const { container } = renderCard()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await Promise.resolve()
    expect(container.innerHTML).toBe('')
  })
})
