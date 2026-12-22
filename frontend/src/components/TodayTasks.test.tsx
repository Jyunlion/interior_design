import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../api/types.ts'
import TodayTasks from './TodayTasks.tsx'

function billingCase(name: string, summary: Record<string, unknown> = { billingReady: 1 }): Case {
  return { id: 1, name, warranty: null, summary } as unknown as Case
}

function stubApi(snoozes: unknown[]) {
  const calls: { method: string; url: string; body: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ method, url, body: String(init?.body ?? '') })
      const body = url.endsWith('/task-snoozes') && method === 'GET' ? snoozes : []
      return Promise.resolve(new Response(method === 'GET' ? JSON.stringify(body) : null, { status: method === 'GET' ? 200 : 204, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function renderTasks(cases: Case[]) {
  return render(
    <MemoryRouter>
      <TodayTasks cases={cases} focus={null} onFocus={() => {}} />
    </MemoryRouter>,
  )
}

describe('TodayTasks snooze', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('snoozes a row until tomorrow or next Monday and lists it under 已延後', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const calls = stubApi([])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 1 期' }))
    expect(screen.getByRole('button', { name: '下週一 12/21 再提醒：可以請款 1 期' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下週一 12/21 再提醒：可以請款 1 期' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /可以請款 1 期/ })).toBeNull())
    const put = calls.find((call) => call.method === 'PUT')
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ taskKey: 'billing', fingerprint: '可以請款 1 期|林宅', until: '2026-12-21' })
    fireEvent.click(screen.getByRole('button', { name: '已延後 1 項' }))
    expect(screen.getByText('12/21 再提醒')).toBeInTheDocument()
  })

  it('shows dates on the options and distinct dates on Sunday', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-20T04:00:00Z'))
    stubApi([])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 1 期' }))
    expect(screen.getByRole('button', { name: '明天 12/21 再提醒：可以請款 1 期' })).toHaveTextContent('明天 12/21')
    expect(screen.getByRole('button', { name: '下週一 12/28 再提醒：可以請款 1 期' })).toHaveTextContent('下週一 12/28')
  })

  it('lists snoozed items with detail and date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    stubApi([{ taskKey: 'billing', fingerprint: '可以請款 1 期|林宅', until: '2026-12-21' }])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '已延後 1 項' }))
    expect(screen.getByText('林宅')).toBeInTheDocument()
    expect(screen.getByText('12/21 再提醒')).toBeInTheDocument()
  })

  it('un-snoozes from the 已延後 list', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const calls = stubApi([{ taskKey: 'billing', fingerprint: '可以請款 1 期|林宅', until: '2026-12-21' }])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '已延後 1 項' }))
    fireEvent.click(screen.getByRole('button', { name: '取消延後：可以請款 1 期' }))
    expect(await screen.findByRole('link', { name: /可以請款 1 期/ })).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST' && call.url.endsWith('/task-snoozes/clear'))).toBe(true)
    expect(screen.queryByRole('button', { name: /已延後/ })).toBeNull()
  })

  it('still shows a new, different occurrence of a snoozed task', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    stubApi([{ taskKey: 'billing', fingerprint: '可以請款 1 期|林宅', until: '2026-12-21' }])
    renderTasks([billingCase('林宅', { billingReady: 2 })])
    expect(await screen.findByRole('link', { name: /可以請款 2 期/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /已延後/ })).toBeNull()
  })

  it('offers only tomorrow for delay risk', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    stubApi([])
    renderTasks([billingCase('林宅', { delayRisks: [{ trade: '水電', crewName: '阿明', reason: 'unfinished' }] })])
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：林宅・可能延誤' }))
    expect(screen.getByRole('button', { name: '明天 12/20 再提醒：林宅・可能延誤' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /下週一/ })).toBeNull()
  })
})
