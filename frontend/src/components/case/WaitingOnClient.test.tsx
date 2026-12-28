import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseClientTodo, CaseSummary } from '../../api/types.ts'
import WaitingOnClient from './WaitingOnClient.tsx'
import { clientTodosWaiting } from '../../lib/attention.ts'
import { combineLines } from '../../lib/caseAlertLines.ts'
import type { CaseAlert } from '../../lib/caseAlerts.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { settleEffects } from '../../test/settle.ts'
import { addDays } from '../../lib/dateText.ts'

const caseData = { id: 7, name: '林宅', clientName: '', summary: {} } as Case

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

const originalScrollIntoView = Element.prototype.scrollIntoView

describe('WaitingOnClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Element.prototype.scrollIntoView = originalScrollIntoView
  })

  it('says a link was never sent instead of blaming the client', async () => {
    stubTodos([{ kind: 'drawing', title: '平面圖 第 1 版', overdue: false, token: 'd', targetId: 9, waitingDays: 0, unsent: true }])
    renderCard()
    expect((await screen.findByText('連結還沒傳給業主')).className).toBe('text-warning')
    expect(screen.queryByText(/業主還沒開連結/)).toBeNull()
  })

  it('asks to update a quote the client cannot sign instead of reminding them', async () => {
    stubTodos([{ kind: 'quote', title: '報價單 第 1 版', amount: 500000, dueOn: addDays(todayInTaipei(), 1), overdue: false, token: 'q', targetId: 11, waitingDays: 9 }])
    const onAlerts = vi.fn()
    const { rerender } = render(<WaitingOnClient caseData={caseData} onAlerts={onAlerts} />, { wrapper: MemoryRouter })
    expect(await screen.findByRole('link', { name: 'LINE 提醒業主' })).toBeInTheDocument()
    rerender(<WaitingOnClient caseData={{ ...caseData, summary: { ...caseData.summary, outdatedCreditQuotes: [11] } }} onAlerts={onAlerts} />)
    expect(await screen.findByText('設計費折抵變了，要先更新報價，業主才能簽')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LINE 提醒業主' })).toBeNull()
    expect(onAlerts).toHaveBeenLastCalledWith('waiting-client', [])
    await settleEffects()
  })

  it('counts what the client can act on, the same number home and the alerts use, and says apart what was never sent', async () => {
    const todo = (kind: CaseClientTodo['kind'], targetId: number, extra: Partial<CaseClientTodo> = {}): CaseClientTodo => ({ kind, title: `${kind} ${targetId}`, overdue: false, token: 't', targetId, waitingDays: 1, ...extra })
    stubTodos([todo('quote', 11), todo('quote', 12), todo('payment', 1, { amount: 5000 }), todo('meeting', 2), todo('change_order', 3), todo('proposal', 4), todo('drawing', 5, { unsent: true })])
    const onAlerts = vi.fn()
    render(<WaitingOnClient caseData={{ ...caseData, summary: { ...caseData.summary, clientTodos: 6, outdatedCreditQuotes: [12] } }} onAlerts={onAlerts} />, { wrapper: MemoryRouter })
    const heading = await screen.findByRole('heading', { name: '等業主處理 5 另有 1 件連結還沒傳' })
    expect(heading.querySelector('.badge')).toHaveTextContent(String(clientTodosWaiting({ clientTodos: 6, outdatedCreditQuotes: [12] } as CaseSummary)))
    await waitFor(() => {
      const alerts = combineLines(onAlerts.mock.lastCall?.[1] ?? [], todayInTaipei())
      expect(alerts.map(({ title }: CaseAlert) => title)).toContain('等業主處理 5 件')
    })
    await settleEffects()
  })

  it('still counts an edited list the client holds, and tells it from links and edits never sent', async () => {
    const todo = (kind: CaseClientTodo['kind'], extra: Partial<CaseClientTodo> = {}): CaseClientTodo => ({ kind, title: kind, overdue: false, token: 't', targetId: 7, since: '2026-12-01T02:00:00Z', waitingDays: 9, ...extra })
    stubTodos([todo('needs', { edited: true }), todo('meeting'), todo('drawing', { unsent: true, since: undefined }), todo('outlets', { unsent: true, edited: true, since: undefined })])
    renderCard()
    expect(await screen.findByRole('heading', { name: '等業主處理 2 其中 1 件有修改還沒傳・另有 1 件連結還沒傳・另有 1 件修改還沒傳' })).toBeInTheDocument()
    expect(screen.getByText('已等 9 天・業主還沒開連結・有修改還沒傳')).toBeInTheDocument()
    expect(screen.getByText('業主確認過，之後的修改還沒傳')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'LINE 提醒業主' })).toHaveLength(1)
    await settleEffects()
  })

  it('names the selections without a day to decide, so the listed ones add up to the count', async () => {
    stubTodos([{ kind: 'selections', title: '選材確認', count: 3, overdue: false, token: 's', targetId: 7, waitingDays: 0, decisions: [
      { location: '客浴', item: '地磚', by: '2026-12-30' }, { location: '主浴', item: '壁磚', by: '2027-01-05' }, { location: '玄關', item: '鞋櫃', by: '' },
    ] }])
    renderCard()
    expect(await screen.findByText('3 項待選')).toBeInTheDocument()
    expect(screen.getAllByText(/前要決定$|就該決定了$/)).toHaveLength(2)
    expect(screen.getByText('另外 1 項沒寫決定期限：玄關・鞋櫃')).toBeInTheDocument()
    await settleEffects()
  })

  it('names the visits the client page also counts', async () => {
    const visit = (id: number, extra = {}) => ({ id, startsOn: addDays(todayInTaipei(), id), startsAt: '', title: '丈量', agreed: false, reply: null, ...extra })
    const todos: CaseClientTodo[] = [{ kind: 'meeting', title: '會議', overdue: false, token: 'm', targetId: 2, waitingDays: 1 }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(
      JSON.stringify(String(input).endsWith('/appointments') ? { appointments: [visit(1), visit(2), visit(3), visit(4, { agreed: true }), visit(-1)], progressToken: '' } : todos),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))))
    renderCard()
    expect(await screen.findByRole('link', { name: '3 個到場時間' })).toHaveAttribute('href', '/cases/7?tab=schedule')
    expect(screen.getByRole('heading', { name: '等業主處理 1' })).toBeInTheDocument()
  })

  it('shows the three most urgent things the client has to do, the rest in place, linking to designer screens', async () => {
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
    const listedLinks = () => within(section).getAllByRole('link').filter((link) => link.textContent !== 'LINE 提醒業主')
    expect(listedLinks().map((link) => link.getAttribute('href'))).toEqual(['/change-orders/21', '/cases/7?tab=payments', '/cases/7?tab=meetings'])
    fireEvent.click(within(section).getByRole('button', { name: /^還有 4 件/ }))
    const links = listedLinks()
    expect(within(section).getAllByRole('link', { name: 'LINE 提醒業主' })).toHaveLength(2)
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/change-orders/21',
      '/cases/7?tab=payments',
      '/cases/7?tab=meetings',
      '/quotes/11?case=7',
      '/cases/7/settlement',
      '/cases/7?tab=selections',
      '/cases/7?tab=punch',
    ])
    expect(within(links[0]).getByText('回覆期限 12/4（五）・已逾期').className).toBe('text-danger')
    expect(within(links[0]).getByText('已等 10 天・業主 12/2 14:30 看過')).toBeTruthy()
    expect(within(links[3]).getByText('已等 3 天・業主還沒開連結').className).toBe('text-warning')
    expect(within(links[1]).getByText('今天請款・業主還沒開連結')).toBeTruthy()
    expect(within(links[5]).getByText('2 項待選')).toBeTruthy()
    expect(within(links[4]).getByText('確認結算單')).toBeTruthy()
    expect(within(section).getByText('7')).toBeTruthy()
  })

  it('keeps the order the client sees, except that an expired quote only the designer can extend comes first', async () => {
    const today = todayInTaipei()
    const task = (targetId: number, title: string, dueOn: string): CaseClientTodo => ({ kind: 'task', title, dueOn, overdue: dueOn < today, targetId, waitingDays: 1 })
    stubTodos([task(1, '逾期的事', addDays(today, -5)), task(2, '今天的事', today), { kind: 'quote', title: '過期報價', dueOn: addDays(today, -2), overdue: true, token: 'q', targetId: 3, waitingDays: 1 }])
    renderCard()
    await screen.findByText('今天的事')
    expect(screen.getAllByText(/^(逾期的事|今天的事|過期報價)$/).map((node) => node.textContent)).toEqual(['過期報價', '今天的事', '逾期的事'])
  })

  it('says until when a quote is valid and that an expired one cannot be signed', async () => {
    stubTodos([
      { kind: 'quote', title: '報價單 第 1 版', amount: 500000, dueOn: '2026-12-31', overdue: true, token: 'q', targetId: 11, since: '2026-12-01T02:00:00Z', waitingDays: 40 },
    ])
    renderCard()
    const section = await screen.findByRole('region', { name: /等業主處理/ })
    expect(within(section).getByText('報價有效至 12/31（四）・已過期，業主不能簽').className).toBe('text-danger')
  })

  it('extends an expired design agreement on its own endpoint', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T02:00:00Z') })
    const puts: { url: string; body: unknown }[] = []
    const todo: CaseClientTodo = { kind: 'design_agreement', title: '設計委託單 第 1 版', amount: 99750, dueOn: '2026-12-14', overdue: true, token: 'a', targetId: 61, since: '2026-12-14T02:00:00Z', waitingDays: 1 }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        puts.push({ url: String(input), body: JSON.parse(String(init.body)) })
        return Promise.resolve(new Response(JSON.stringify({ id: 61, validUntil: '2027-01-14', expired: false }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify([todo]), { status: 200 }))
    }))
    try {
      renderCard()
      const section = await screen.findByRole('region', { name: /等業主處理/ })
      expect(within(section).getByText('委託單有效至 12/14（一）・已過期，業主不能簽').className).toBe('text-danger')
      const extend = within(section).getByRole('button', { name: '延長 30 天' })
      const reminder = within(section).getByRole('link', { name: 'LINE 提醒業主' })
      expect(extend.compareDocumentPosition(reminder)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      expect(extend).toHaveClass('button--primary')
      expect(reminder).not.toHaveClass('button--line')
      fireEvent.click(extend)
      expect(await within(section).findByRole('status')).toHaveTextContent('委託單有效期限已延長到 2027/01/14，業主又能簽了，可以傳 LINE 讓業主知道')
      const after = within(section).getByRole('link', { name: 'LINE 提醒業主' })
      expect(after).toHaveClass('button--line')
      expect(decodeURIComponent(after.getAttribute('href') ?? '')).toContain('有效到 1/14（四）')
      expect(puts).toEqual([{ url: '/api/design-agreements/61/valid-until', body: { validUntil: '2027-01-14' } }])
    } finally {
      vi.useRealTimers()
    }
  })

  it('warns about a quote expiring soon and extends it 30 days in one tap', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const puts: { url: string; body: unknown }[] = []
    const todos: CaseClientTodo[] = [
      { kind: 'quote', title: '報價單 第 1 版', amount: 500000, dueOn: '2026-12-17', overdue: false, token: 'q', targetId: 11, since: '2026-11-17T02:00:00Z', waitingDays: 28 },
      { kind: 'quote', title: '報價單 第 2 版', amount: 400000, dueOn: '2026-12-31', overdue: false, token: 'q2', targetId: 12, since: '2026-12-01T02:00:00Z', waitingDays: 14 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body))
          puts.push({ url: String(input), body })
          return Promise.resolve(new Response(JSON.stringify({ id: 11, validUntil: body.validUntil, expired: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    try {
      renderCard()
      const section = await screen.findByRole('region', { name: /等業主處理/ })
      expect(within(section).getByText('報價有效至 12/17（四）・報價 2 天後到期').className).toBe('text-warning')
      expect(within(section).getByText('報價有效至 12/31（四）').className).toBe('muted')
      const buttons = within(section).getAllByRole('button', { name: '延長 30 天' })
      expect(buttons).toHaveLength(1)
      fireEvent.click(buttons[0])
      expect(await within(section).findByRole('status')).toHaveTextContent('報價有效期限已延長到 2027/01/16')
      expect(puts).toEqual([{ url: '/api/quotes/11/valid-until', body: { validUntil: '2027-01-16' } }])
      expect(within(section).getByText('報價有效至 1/16（六）').className).toBe('muted')
      expect(within(section).queryByRole('button', { name: '延長 30 天' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reminds the client about an overdue change order on LINE without offering an extension', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const posts: string[] = []
    const todos: CaseClientTodo[] = [
      {
        kind: 'change_order', title: '#2 加做書櫃', amount: 12000, dueOn: '2026-12-12', overdue: true, token: 'co', targetId: 21, since: '2026-12-09T02:00:00Z',
        waitingDays: 6, extraDays: 3,
      },
      { kind: 'change_order', title: '#3 換燈具', amount: 3000, dueOn: '2026-12-20', overdue: false, token: 'co3', targetId: 22, waitingDays: 1 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          return Promise.resolve(new Response(JSON.stringify({ id: 21, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onChanged = vi.fn()
    try {
      render(
        <MemoryRouter>
          <WaitingOnClient onChanged={onChanged} caseData={{ ...caseData, name: '林宅', clientName: '林先生' }} />
        </MemoryRouter>,
      )
      const section = await screen.findByRole('region', { name: /等業主處理/ })
      const reminders = within(section).getAllByRole('link', { name: 'LINE 提醒業主' })
      expect(reminders).toHaveLength(1)
      expect(within(section).queryByRole('button', { name: '延長 30 天' })).toBeNull()
      const text = decodeURIComponent(reminders[0].getAttribute('href') ?? '')
      expect(text).toContain('林先生您好，之前傳給您的變更單「#2 加做書櫃」，不知道您看過了嗎？')
      expect(text).toContain('追加 NT$ 12,000，完工日會延後 3 天，麻煩您儘快回覆')
      expect(text).toContain('/s/co')
      fireEvent.click(reminders[0])
      expect(await within(section).findByText('上次提醒 12/15・共 1 次')).toBeTruthy()
      expect(posts).toEqual(['/api/change-orders/21/reminded'])
      expect(onChanged).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reminds the client about an expiring quote on LINE and shows the last reminder', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const posts: string[] = []
    const todos: CaseClientTodo[] = [
      {
        kind: 'quote', title: '報價單 第 1 版', amount: 500000, dueOn: '2026-12-17', overdue: false, token: 'q', targetId: 11, since: '2026-11-17T02:00:00Z',
        waitingDays: 28, lastRemindedAt: '2026-12-12T03:00:00Z', remindCount: 3,
      },
      { kind: 'quote', title: '報價單 第 2 版', amount: 400000, dueOn: '2026-12-31', overdue: false, token: 'q2', targetId: 12, waitingDays: 14 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          return Promise.resolve(new Response(JSON.stringify({ id: 11, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 4 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    try {
      render(
        <MemoryRouter>
          <WaitingOnClient caseData={{ ...caseData, name: '林宅', clientName: '林先生' }} />
        </MemoryRouter>,
      )
      const section = await screen.findByRole('region', { name: /等業主處理/ })
      const reminders = within(section).getAllByRole('link', { name: 'LINE 提醒業主' })
      expect(reminders).toHaveLength(1)
      const text = decodeURIComponent(reminders[0].getAttribute('href') ?? '')
      expect(text).toContain('林先生您好，之前傳給您的報價有效到 12/17（四）')
      expect(text).toContain('/s/q')
      expect(within(section).getByText('上次提醒 12/12・共 3 次')).toBeTruthy()
      fireEvent.click(reminders[0])
      expect(await within(section).findByText('上次提醒 12/15・共 4 次')).toBeTruthy()
      expect(posts).toEqual(['/api/quotes/11/reminded'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('extends an expired quote from today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(new Response(JSON.stringify({ id: 11, validUntil: '2027-01-14', expired: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        }
        const todos = [{ kind: 'quote', title: '報價單', dueOn: '2026-12-10', overdue: true, token: 'q', targetId: 11, waitingDays: 40 }]
        return Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    try {
      renderCard()
      fireEvent.click(await screen.findByRole('button', { name: '延長 30 天' }))
      await screen.findByRole('status')
      expect(bodies).toEqual([{ validUntil: '2027-01-14' }])
      expect(screen.queryByText(/已過期/)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reminds the client about a meeting note and selections waiting too long, counting each', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const posts: string[] = []
    const todos: CaseClientTodo[] = [
      { kind: 'selections', title: '選材確認', count: 2, overdue: false, token: 'sel', targetId: 7, since: '2026-12-11T02:00:00Z', waitingDays: 4 },
      { kind: 'meeting', title: '2026-12-10 廚房 現場討論', overdue: false, token: 'mt', targetId: 41, since: '2026-12-12T02:00:00Z', waitingDays: 3, lastRemindedAt: '2026-12-14T02:00:00Z', remindCount: 1 },
      { kind: 'meeting', title: '2026-12-14 浴室討論', overdue: false, token: 'mt2', targetId: 42, since: '2026-12-13T02:00:00Z', waitingDays: 2 },
      { kind: 'selections', title: '選材確認', count: 1, overdue: false, token: 'sel2', targetId: 8, waitingDays: 0 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          return Promise.resolve(new Response(JSON.stringify({ id: 41, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: posts.length + 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    try {
      render(
        <MemoryRouter>
          <WaitingOnClient caseData={{ ...caseData, name: '林宅', clientName: '林先生' }} />
        </MemoryRouter>,
      )
      const section = await screen.findByRole('region', { name: /等業主處理/ })
      const reminders = within(section).getAllByRole('link', { name: 'LINE 提醒業主' })
      expect(reminders).toHaveLength(2)
      const selections = decodeURIComponent(reminders[0].getAttribute('href') ?? '')
      expect(selections).toContain('林先生您好，之前傳給您的選材還有 2 項等您確認')
      expect(selections).toContain('/s/sel')
      const meeting = decodeURIComponent(reminders[1].getAttribute('href') ?? '')
      expect(meeting).toContain('林先生您好，之前傳給您 12/10（四）「廚房 現場討論」的會議紀錄')
      expect(meeting).toContain('/s/mt')
      expect(within(section).getByText('上次提醒 12/14・共 1 次')).toBeTruthy()
      fireEvent.click(reminders[1])
      expect(await within(section).findByText('上次提醒 12/15・共 2 次')).toBeTruthy()
      fireEvent.click(reminders[0])
      expect(await within(section).findByText('上次提醒 12/15・共 3 次')).toBeTruthy()
      expect(posts).toEqual(['/api/meetings/41/reminded', '/api/cases/7/selections-reminded'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('hides itself when the client has nothing to do', async () => {
    const fetchMock = stubTodos([])
    const { container } = renderCard()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await Promise.resolve()
    expect(container.innerHTML).toBe('')
  })

  it('reminds the client about acceptance and the settlement once they waited 3 days', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const posts: string[] = []
    const todos: CaseClientTodo[] = [
      { kind: 'acceptance', title: '完工驗收簽名', overdue: false, token: 'acc', targetId: 7, since: '2026-12-11T02:00:00Z', waitingDays: 4, fixedCount: 2 },
      { kind: 'settlement', title: '結算單 第 1 版', amount: 45000, overdue: false, token: 'set', targetId: 51, since: '2026-12-12T02:00:00Z', waitingDays: 3, lastRemindedAt: '2026-12-14T02:00:00Z', remindCount: 1 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          return Promise.resolve(new Response(JSON.stringify({ id: 51, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: posts.length + 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    try {
      render(
        <MemoryRouter>
          <WaitingOnClient caseData={{ ...caseData, clientName: '林先生' }} />
        </MemoryRouter>,
      )
      const section = await screen.findByRole('region', { name: /等業主處理/ })
      const [acceptance, settlement] = within(section).getAllByRole('link', { name: 'LINE 提醒業主' })
      expect(decodeURIComponent(acceptance.getAttribute('href') ?? '')).toContain('林先生您好，「林宅」驗收時提到的 2 項缺失都已經改善完成')
      expect(decodeURIComponent(acceptance.getAttribute('href') ?? '')).toContain('/s/acc')
      expect(decodeURIComponent(settlement.getAttribute('href') ?? '')).toContain('完工結算單（本次尾款 NT$ 45,000）')
      expect(within(section).getByText('上次提醒 12/14・共 1 次')).toBeTruthy()
      fireEvent.click(acceptance)
      fireEvent.click(settlement)
      expect(await within(section).findByText('上次提醒 12/15・共 3 次')).toBeTruthy()
      expect(posts).toEqual(['/api/cases/7/acceptance-reminded', '/api/settlements/51/reminded'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('links the handover todo to its card and reminds with the items still unticked', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const posts: string[] = []
    const todos: CaseClientTodo[] = [{ kind: 'handover', title: '交屋點交簽收', count: 2, overdue: false, token: 'hand', targetId: 7, since: '2026-12-11T02:00:00Z', waitingDays: 4 }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          return Promise.resolve(new Response(JSON.stringify({ lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        }
        return Promise.resolve(new Response(JSON.stringify(todos), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    try {
      renderCard()
      const section = await screen.findByRole('region', { name: /等業主處理/ })
      expect(within(section).getByText('業主還有 2 項沒勾收到')).toBeTruthy()
      expect(within(section).getByText('交屋點交簽收').closest('a')?.getAttribute('href')).toBe('/cases/7?tab=punch#case-handover')
      const remind = within(section).getByRole('link', { name: 'LINE 提醒業主' })
      expect(decodeURIComponent(remind.getAttribute('href') ?? '')).toContain('還有 2 項等您確認收到')
      fireEvent.click(remind)
      await vi.waitFor(() => expect(posts).toEqual(['/api/cases/7/handover-reminded']))
    } finally {
      vi.useRealTimers()
    }
  })

  it('scrolls itself into view when the home card opened the case for reminders', async () => {
    stubTodos([{ kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false, token: 'm', targetId: 41, since: '2026-12-01T02:00:00Z', waitingDays: 10 }])
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    render(
      <MemoryRouter initialEntries={['/cases/7#waiting-client']}>
        <WaitingOnClient caseData={caseData} />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: /等業主處理/ })
    expect(section.id).toBe('waiting-client')
    await vi.waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1))
    expect(scrolled.mock.contexts[0]).toBe(section)
  })

  it('does not scroll when the case was opened normally', async () => {
    stubTodos([{ kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false, token: 'm', targetId: 41, since: '2026-12-01T02:00:00Z', waitingDays: 10 }])
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    renderCard()
    await screen.findByRole('region', { name: /等業主處理/ })
    await settleEffects()
    expect(scrolled).not.toHaveBeenCalled()
  })

  it('lists a task given to the client without a link or LINE reminder', async () => {
    stubTodos([{ kind: 'task', id: 9, title: '請挑選浴室磁磚花色', dueOn: '2026-12-04', overdue: true, targetId: 9, since: '2026-12-01T02:00:00Z', waitingDays: 10 }])
    renderCard()
    const section = await screen.findByRole('region', { name: /等業主處理/ })
    expect(section).toHaveTextContent('設計師交辦')
    expect(section).toHaveTextContent('請挑選浴室磁磚花色')
    expect(section).toHaveTextContent('到期 12/4（五）・已逾期')
    expect(section).toHaveTextContent('已等 10 天・業主在進度連結按「我完成了」後會通知您')
    expect(within(section).queryByRole('link')).toBeNull()
  })
})
