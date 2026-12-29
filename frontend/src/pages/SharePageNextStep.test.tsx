import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientTodo, ShareView } from '../api/types.ts'
import SharePage from './SharePage.tsx'

const caseInfo = { name: '林宅', address: '台北市', clientName: '林美華' }
const noMoney = { lines: [], total: 0, paid: 0, remaining: 0 }

const task: ClientTodo = { kind: 'task', id: 7, title: '選門把', overdue: false }
const needs: ClientTodo = { kind: 'needs', title: '需求清單', overdue: false, token: 'needs-token' }
const outlets: ClientTodo = { kind: 'outlets', title: '開關插座表', overdue: false, token: 'outlets-token' }
const quote: ClientTodo = { kind: 'quote', title: '報價單 第 1 版', dueOn: '2026-12-01', overdue: true, token: 'quote-token' }

let clientItems: unknown[] = []

function progressView(todos: ClientTodo[]): ShareView {
  return {
    kind: 'progress',
    case: caseInfo,
    studio: { name: '木與光' },
    progress: {
      siteLogs: [], changeOrders: [], payments: [], upcoming: [], schedule: [], selections: [], finishChanges: [], canRepair: false, documents: [], designFees: [], repairs: [], canRequest: false, requests: [], todos, clientItems, warranty: null,
      money: { contractReady: false, construction: noMoney, retentionHeld: 0, designFees: noMoney, advances: noMoney, paidTotal: 0, remainingTotal: 0 },
    },
  } as unknown as ShareView
}

function listView(kind: 'needs' | 'outlets', confirmed = false): ShareView {
  const line = kind === 'needs' ? { id: 1, space: '客廳', text: '大沙發', priority: 'must', note: '', skipReason: '' } : { id: 1, space: '客廳', kind: '雙插', quantity: 2, heightCm: 30, purpose: '電視', note: '', clientNote: '', addedByClient: false }
  const list = { lines: [line], seen: 'v1', awaiting: !confirmed, unsent: false, confirmed: confirmed ? { version: 1, confirmedBy: '林美華', confirmedAt: '2026-12-22T02:00:00Z', lines: [line] } : null }
  return { kind, case: caseInfo, [kind]: list } as unknown as ShareView
}

const quoteView = {
  kind: 'quote',
  case: caseInfo,
  quote: { id: 1, version: 1, status: 'sent', subtotal: 100, discount: 0, total: 100, items: [], sentAt: '2026-11-01T00:00:00Z', createdAt: '2026-11-01T00:00:00Z', confirmedAt: null, confirmedBy: '', terms: '', validUntil: '2026-12-01', expired: true, signed: false },
  questions: { canAsk: true, items: [] },
} as unknown as ShareView

const paymentView = {
  kind: 'payment',
  case: caseInfo,
  payment: { id: 1, kind: 'construction', title: '第 1 期', amount: 300000, paidAmount: 0, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', dueOn: '2026-12-24', paidAt: null, adjustments: [], transferReports: [] },
} as unknown as ShareView

describe('answering documents one after another from the progress link', () => {
  let left: ClientTodo[]
  let asked: string[]

  beforeEach(() => {
    left = [needs, outlets, quote]
    asked = []
    clientItems = []
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const path = String(input).replace('/api/share/', '')
        asked.push(`${init?.method ?? 'GET'} ${path}`)
        const answers: Record<string, () => unknown> = {
          'progress-token': () => progressView(left),
          'progress-token/todos': () => ({ todos: left, appointments: [] }),
          'needs-token': () => listView('needs', !left.includes(needs)),
          'outlets-token': () => listView('outlets', !left.includes(outlets)),
          'quote-token': () => quoteView,
          'pay-token': () => paymentView,
          'progress-token/todos/7/done': () => {
            left = left.filter((todo) => todo !== task)
            return progressView(left)
          },
          'needs-token/needs-confirm': () => {
            left = left.filter((todo) => todo !== needs)
            return listView('needs', true)
          },
          'outlets-token/outlets-confirm': () => {
            left = left.filter((todo) => todo !== outlets)
            return listView('outlets', true)
          },
        }
        return Promise.resolve(new Response(JSON.stringify(answers[path]()), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  function open(path: string) {
    const router = createMemoryRouter([{ path: '/s/:token', element: <SharePage /> }], { initialEntries: [path] })
    render(<RouterProvider router={router} />)
    return router
  }

  async function confirmList(name: RegExp) {
    fireEvent.click(await screen.findByRole('button', { name }))
    return screen.findByRole('region', { name: '下一件事' })
  }

  it('offers the next thing and the way back, and the list is fresh on return', async () => {
    const router = open('/s/progress-token')
    fireEvent.click(await screen.findByRole('link', { name: /確認需求清單/ }))
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林美華' } })
    expect(screen.getByRole('link', { name: '‹ 回進度頁' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    expect(router.state.location.pathname + router.state.location.search + router.state.location.hash).toBe('/s/needs-token')

    const afterNeeds = await confirmList(/^確認這份需求清單/)
    fireEvent.click(await within(afterNeeds).findByRole('link', { name: '下一件：確認開關插座表' }))
    expect(await screen.findByLabelText('您的姓名')).toHaveValue('林美華')

    const afterOutlets = await confirmList(/^確認這份開關插座表/)
    expect(await within(afterOutlets).findByText('目前沒有其他要您處理的事。')).toBeInTheDocument()
    fireEvent.click(within(afterOutlets).getByRole('link', { name: '回進度頁' }))
    const nothingLeft = await screen.findByText('目前沒有需要您處理的事。')
    await waitFor(() => expect(nothingLeft).toHaveFocus())
    expect(router.state.location.pathname).toBe('/s/progress-token')
    expect(router.state.location.state).toBeNull()
  })

  it('returns to the same row when she came back without answering', async () => {
    const router = open('/s/progress-token')
    fireEvent.click(await screen.findByRole('link', { name: /確認開關插座表/ }))
    await screen.findByLabelText('您的姓名')
    await router.navigate(-1)
    await waitFor(() => expect(screen.getByRole('link', { name: /確認開關插座表/ })).toHaveFocus())
  })

  it('lands on the very thing, opened, when it is answered on the progress page', async () => {
    const size = { plan: '', brandModel: '', widthMm: 0, depthMm: 0, heightMm: 0, voltage: '', photoIds: [], gaps: ['width'], revision: 1, used: false }
    const filled = { ...size, gaps: [], plan: 'keep', widthMm: 600 }
    const item = { quantity: 1, specNote: '', neededBy: '', trade: '', status: 'pending', dueSoon: false, overdue: false }
    clientItems = [{ ...item, id: 1, name: '冰箱', size: filled }, { ...item, id: 2, name: '洗衣機', size }]
    left = [needs, { kind: 'item_sizes', title: '家電尺寸', count: 1, overdue: false }]
    open('/s/progress-token')
    fireEvent.click(await screen.findByRole('link', { name: /確認需求清單/ }))
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林美華' } })
    const afterNeeds = await confirmList(/^確認這份需求清單/)
    fireEvent.click(await within(afterNeeds).findByRole('link', { name: '下一件：填家電家具尺寸' }))
    const heading = await screen.findByRole('heading', { name: '家電家具尺寸' })
    await waitFor(() => expect(heading.closest('details')).toHaveAttribute('open'))
    expect(heading.closest('summary')).toHaveFocus()
    expect(screen.getByRole('button', { name: '儲存' }).closest('li')).toHaveTextContent('洗衣機')
  })

  it('puts off something that cannot be finished now, for this visit', async () => {
    const sizes: ClientTodo = { kind: 'item_sizes', title: '家電尺寸', count: 2, dueOn: '2026-12-24', overdue: false }
    left = [needs, outlets, sizes]
    open('/s/progress-token')
    fireEvent.click(await screen.findByRole('link', { name: /確認需求清單/ }))
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林美華' } })
    const afterNeeds = await confirmList(/^確認這份需求清單/)
    expect(await within(afterNeeds).findByText('下一件：填家電家具尺寸')).toBeInTheDocument()
    fireEvent.click(within(afterNeeds).getByRole('button', { name: '先跳過，看下一件' }))
    fireEvent.click(within(afterNeeds).getByRole('link', { name: '下一件：確認開關插座表' }))
    const afterOutlets = await confirmList(/^確認這份開關插座表/)
    expect(await within(afterOutlets).findByText('剩下 1 件您先跳過了，有空再回進度頁處理。')).toBeInTheDocument()
    expect(within(afterOutlets).queryByRole('button', { name: '先跳過，看下一件' })).toBeNull()
  })

  it('lets her put off a payment and go on', async () => {
    const payment: ClientTodo = { kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-24', overdue: false, token: 'pay-token' }
    left = [payment, outlets]
    open('/s/progress-token')
    fireEvent.click(await screen.findByRole('link', { name: /第 1 期/ }))
    fireEvent.click(await screen.findByRole('button', { name: '先跳過，看下一件' }))
    const next = await screen.findByRole('region', { name: '下一件事' })
    fireEvent.click(await within(next).findByRole('link', { name: '下一件：確認開關插座表' }))
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林美華' } })
    const afterOutlets = await confirmList(/^確認這份開關插座表/)
    expect(await within(afterOutlets).findByText('剩下 1 件您先跳過了，有空再回進度頁處理。')).toBeInTheDocument()
  })

  it('says nothing about the progress page on a document opened directly', async () => {
    open('/s/needs-token')
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林美華' } })
    fireEvent.click(screen.getByRole('button', { name: /^確認這份需求清單/ }))
    expect(await screen.findByText(/已送出，設計師會收到通知/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /回進度頁/ })).toBeNull()
    expect(screen.queryByText(/進度連結/)).toBeNull()
    expect(screen.queryByRole('region', { name: '下一件事' })).toBeNull()
    expect(asked).toEqual(['GET needs-token', 'POST needs-token/needs-confirm'])
    expect(document.body.innerHTML).not.toContain('progress-token')
  })

  it('opens the question form when she asks about an expired quote', async () => {
    open('/s/progress-token')
    fireEvent.click(await screen.findByRole('link', { name: '先問設計師' }))
    expect(await screen.findByRole('button', { name: '送給設計師' })).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByRole('heading', { name: '簽名前想問的' })).toHaveFocus())
  })

  it('carries the name from an answer sent on the progress page to the next document', async () => {
    left = [task, needs]
    open('/s/progress-token')
    fireEvent.click(await screen.findByRole('button', { name: '我完成了' }))
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林美華' } })
    fireEvent.click(screen.getByRole('button', { name: '送出，我完成了' }))
    await waitFor(() => expect(left).toEqual([needs]))
    fireEvent.click(await screen.findByRole('link', { name: /確認需求清單/ }))
    expect(await screen.findByRole('button', { name: /^確認這份需求清單/ })).toBeInTheDocument()
    expect(screen.getByDisplayValue('林美華')).toBeInTheDocument()
  })
})
