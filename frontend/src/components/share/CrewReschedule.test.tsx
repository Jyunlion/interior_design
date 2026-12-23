import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

const crew: ShareCrew = {
  trade: '泥作', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: null, confirmedBy: '',
  doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] },
}

describe('a visit past its last day', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T02:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('leads with reporting done, and asks for more days by the finish date only', async () => {
    const bodies: unknown[] = []
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Promise.resolve(new Response(JSON.stringify({ kind: 'crew', crew }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<CrewView token="abc" crew={crew} address="" onUpdated={() => {}} />)
    expect(screen.queryByRole('button', { name: '可以進場，確認' })).toBeNull()
    expect(screen.getByText('日期過了，還沒回報完工')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--primary')
    fireEvent.click(screen.getByRole('button', { name: '還沒做完，要多幾天' }))
    const form = within(screen.getByRole('form', { name: '還沒做完，要多幾天' }))
    expect(form.queryByLabelText('可以進場的日期')).toBeNull()
    fireEvent.click(form.getByRole('button', { name: '材料未到' }))
    fireEvent.click(form.getByRole('button', { name: '送出改期需求' }))
    expect(form.getByText('請選哪一天做得完')).toBeInTheDocument()
    fireEvent.change(form.getByLabelText('哪一天做得完'), { target: { value: '2026-12-21' } })
    fireEvent.click(form.getByRole('button', { name: '送出改期需求' }))
    await waitFor(() => expect(bodies).toEqual([{ name: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-21', reason: '材料未到' }]))
  })
})
