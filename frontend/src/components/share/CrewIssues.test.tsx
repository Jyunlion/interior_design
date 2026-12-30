import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareCrewIssue, ShareView } from '../../api/types.ts'
import CrewIssues, { IssueForm } from './CrewIssues.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'

const crew: ShareCrew = {
  trade: '水電',
  crewName: '阿明',
  startsOn: '2026-12-14',
  endsOn: '2026-12-16',
  note: '',
  siteRules: '',
  confirmedAt: null,
  confirmedBy: '',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  drawings: [],
  reschedule: null,
  neighbors: [],
  work: { hasConfirmedQuote: false, items: [] },
}

const waiting: ShareCrewIssue = {
  id: 1,
  description: '浴室牆內漏水',
  waiting: true,
  reporter: '阿明',
  progress: 'waiting',
  reply: '',
  createdAt: '2026-12-14T02:00:00Z',
  photoIds: [8],
}

const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }

function stubFetch() {
  const calls: { url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function renderIssues(issues: ShareCrewIssue[], onUpdated = vi.fn(), onClose = vi.fn()) {
  const withIssues = { ...crew, issues }
  render(
    <CrewSignerProvider token="abc" crew={withIssues}>
      <IssueForm token="abc" onUpdated={onUpdated} onClose={onClose} />
      <CrewIssues token="abc" crew={withIssues} onUpdated={onUpdated} />
    </CrewSignerProvider>,
  )
  return onUpdated
}

describe('CrewIssues', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends what happened with the waiting choice', async () => {
    const calls = stubFetch()
    const onUpdated = renderIssues([])
    fireEvent.change(screen.getByLabelText('發生什麼事'), { target: { value: ' 水管位置跟圖不同 ' } })
    fireEvent.click(screen.getByLabelText('先停下來等你回覆'))
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(view, '✓ 已告訴設計師，回覆會寫在「現場問題」'))
    expect(calls).toEqual([{ url: '/api/share/abc/crew-issues', body: { name: '阿明', description: '水管位置跟圖不同', waiting: true, photoIds: [] } }])
  })

  it('sends the extra money the crew asks for, and keeps the form when it cannot be read', async () => {
    const calls = stubFetch()
    const onUpdated = renderIssues([])
    fireEvent.click(screen.getByRole('button', { name: '漏水' }))
    const extra = screen.getByLabelText('要加多少錢（選填）')
    expect(extra).toHaveAttribute('inputmode', 'numeric')
    fireEvent.change(extra, { target: { value: '三千' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(extra).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(/要加的錢請填 1 元到/)).toBeInTheDocument()
    expect(calls).toEqual([])
    fireEvent.change(extra, { target: { value: '3,000' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(calls).toEqual([{ url: '/api/share/abc/crew-issues', body: { name: '阿明', description: '漏水', waiting: false, photoIds: [], extraAmount: 3000 } }])
  })

  it('shows the crew the extra money they asked for', () => {
    renderIssues([{ ...waiting, extraAmount: 3000 }, { ...waiting, id: 2 }])
    expect(screen.getAllByText(/^要加 NT\$/).map((line) => line.textContent?.replace(/\s/g, ' '))).toEqual(['要加 NT$ 3,000'])
  })

  it('asks for what happened before sending', () => {
    const calls = stubFetch()
    renderIssues([])
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(screen.getByText('請點一種情況、拍照，或寫發生什麼事')).toBeInTheDocument()
    expect(screen.getByLabelText('發生什麼事')).toHaveAttribute('aria-invalid', 'true')
    expect(calls).toEqual([])
  })

  it('starts from a tapped situation and keeps the words typed after it', async () => {
    const calls = stubFetch()
    renderIssues([])
    fireEvent.click(screen.getByRole('button', { name: '漏水' }))
    fireEvent.change(screen.getByLabelText('發生什麼事'), { target: { value: '漏水：浴室天花' } })
    fireEvent.click(screen.getByRole('button', { name: '尺寸不合' }))
    expect(screen.getByLabelText('發生什麼事')).toHaveValue('尺寸不合：浴室天花')
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await vi.waitFor(() => expect(calls[0].body).toMatchObject({ description: '尺寸不合：浴室天花' }))
  })

  it('withdraws an unhandled report after asking', async () => {
    const calls = stubFetch()
    const onUpdated = renderIssues([waiting])
    expect(screen.getByText('等設計師回覆')).toBeInTheDocument()
    expect(screen.getByText('阿明 回報・停下來等回覆')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '撤回' }))
    expect(calls).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '確定撤回' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(calls[0].url).toBe('/api/share/abc/crew-issues/1/withdraw')
  })

  it('shows the reply and no longer lets the crew withdraw', () => {
    renderIssues([{ ...waiting, progress: 'replied', reply: '往左移 10 公分' }])
    expect(screen.getByText('設計師回覆：往左移 10 公分')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '撤回' })).toBeNull()
  })

  it('says whether the pay for approved extra work is agreed', () => {
    renderIssues([
      { ...waiting, id: 1, progress: 'client_approved', extraPay: 'open' },
      { ...waiting, id: 2, progress: 'client_approved', extraPay: 'agreed' },
      { ...waiting, id: 3, progress: 'client_approved', extraPay: 'by_day' },
      { ...waiting, id: 4, progress: 'replied' },
    ])
    expect(screen.getAllByText('這段工錢還沒談好，先跟設計師確認')).toHaveLength(1)
    expect(screen.getAllByText('工錢已談好，以議定工錢為準')).toHaveLength(1)
    expect(screen.getAllByText('工錢照點工算，做幾天記幾天')).toHaveLength(1)
  })

  it('tells the crew to hold while the client decides', () => {
    renderIssues([{ ...waiting, progress: 'client_pending' }])
    expect(screen.getByText('等業主決定')).toBeInTheDocument()
    expect(screen.getByText('變更單已經給業主，業主同意前先不要做這一項。')).toBeInTheDocument()
  })

  it('does not claim the client was asked while the designer is still preparing', () => {
    renderIssues([{ ...waiting, progress: 'preparing' }])
    expect(screen.getByText('設計師準備變更單')).toBeInTheDocument()
    expect(screen.getByText('還沒問業主，這一項先不要做。')).toBeInTheDocument()
  })
})
