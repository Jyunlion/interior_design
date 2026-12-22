import { fireEvent, render as renderInDom, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../../api/types.ts'
import CrewDoneReview from './CrewDoneReview.tsx'

const assignment = {
  id: 4,
  caseId: 2,
  caseName: '林宅',
  trade: '水電',
  crewName: '阿明',
  doneAt: '2026-12-20T02:00:00Z',
  doneConfirmedAt: null,
  rework: null,
} as unknown as CrewAssignment

function render(ui: ReactElement) {
  return renderInDom(<MemoryRouter>{ui}</MemoryRouter>)
}

function runNow(action: () => Promise<unknown>) {
  return action().then(() => true)
}

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubFetch() {
  const fetchMock = vi.fn((url: string, _init?: RequestInit) => json(String(url).endsWith('/link') ? { token: 'crewtoken', work: { items: [] } } : {}))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function bodyOf(fetchMock: ReturnType<typeof stubFetch>, path: string) {
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith(path))
  return call ? { method: call[1]?.method, body: JSON.parse(String(call[1]?.body)) } : null
}

describe('CrewDoneReview', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing before the crew reports done', () => {
    render(<CrewDoneReview assignment={{ ...assignment, doneAt: null }} run={runNow} />)
    expect(screen.queryByRole('region', { name: '完工確認' })).toBeNull()
  })

  it('confirms the done report and offers the LINE text', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={assignment} run={runNow} />)
    expect(screen.getByText('完工待確認')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    expect(await screen.findByText('已確認完工，告訴師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toEqual({ method: 'PUT', body: { confirmed: true } })
    expect(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href')).toContain(encodeURIComponent('阿明師傅您好，「林宅」水電我看過了，確認完工'))
  })

  it('requires a note before asking for rework and sends it', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={assignment} run={runNow} />)
    fireEvent.click(screen.getByRole('button', { name: '請師傅補做' }))
    fireEvent.click(screen.getByRole('button', { name: '送出補做要求' }))
    expect(screen.getByText('請寫要補做的地方')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '要補做的地方' })).toHaveAttribute('maxLength', '300')
    fireEvent.change(screen.getByRole('textbox', { name: '要補做的地方' }), { target: { value: ' 門檻收邊 ' } })
    fireEvent.click(screen.getByRole('button', { name: '送出補做要求' }))
    expect(await screen.findByText('已請師傅補做，傳給師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/rework')).toEqual({ method: 'POST', body: { note: '門檻收邊', photoIds: [] } })
  })

  it('shows an open rework with its note and still allows confirming', () => {
    stubFetch()
    const rework = { requestedAt: '2026-12-20T03:00:00Z', note: '門檻收邊', photoIds: [9], doneAt: null, doneBy: '', doneNote: '' }
    render(<CrewDoneReview assignment={{ ...assignment, rework }} run={runNow} />)
    expect(screen.getByText(/^已請師傅補做・/)).toBeInTheDocument()
    expect(screen.getByText('門檻收邊')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '水電補做照片' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '確認完工' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '請師傅補做' })).toBeNull()
  })

  it('shows the crew rework report as waiting for confirmation', () => {
    stubFetch()
    const rework = { requestedAt: '2026-12-20T03:00:00Z', note: '門檻收邊', photoIds: [], doneAt: '2026-12-21T03:00:00Z', doneBy: '阿明', doneNote: '已重新收邊' }
    render(<CrewDoneReview assignment={{ ...assignment, rework }} run={runNow} />)
    expect(screen.getByText(/^阿明 .* 回報補做完成$/)).toBeInTheDocument()
    expect(screen.getByText('已重新收邊')).toBeInTheDocument()
    expect(screen.getByText('完工待確認')).toBeInTheDocument()
  })

  it('keeps the past rework request behind a tap once the crew reported it done or the work is confirmed', () => {
    stubFetch()
    const rework = { requestedAt: '2026-12-20T03:00:00Z', note: '門檻收邊', photoIds: [9], doneAt: '2026-12-21T03:00:00Z', doneBy: '阿明', doneNote: '' }
    const { unmount } = render(<CrewDoneReview assignment={{ ...assignment, rework }} run={runNow} />)
    const request = screen.getByText('當時請師傅補做：門檻收邊').closest('details')
    expect(request).not.toHaveAttribute('open')
    expect(screen.getByText('・1 張照片')).toBeInTheDocument()
    unmount()
    render(<CrewDoneReview assignment={{ ...assignment, rework, doneConfirmedAt: '2026-12-22T03:00:00Z' }} run={runNow} />)
    expect(screen.getByText('當時請師傅補做：門檻收邊')).toBeInTheDocument()
  })

  it('asks again before confirming while punch items of the trade are still open', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={{ ...assignment, openPunchItems: 2 }} run={runNow} />)
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    const ask = screen.getByRole('alertdialog', { name: '還有缺失未改善' })
    expect(ask).toHaveTextContent('仍有 2 項缺失未改善，仍要確認完工？')
    expect(screen.getByRole('link', { name: '看水電的缺失' })).toHaveAttribute('href', '/cases/2?tab=punch')
    expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '先不確認' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    fireEvent.click(screen.getByRole('button', { name: '仍要確認完工' }))
    expect(await screen.findByText('已確認完工，告訴師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toEqual({ method: 'PUT', body: { confirmed: true } })
  })

  it('undoes a confirmation', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={{ ...assignment, doneConfirmedAt: '2026-12-21T03:00:00Z' }} run={runNow} />)
    expect(screen.getByText(/^✓ 已確認完工・/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消確認' }))
    await vi.waitFor(() => expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toEqual({ method: 'PUT', body: { confirmed: false } }))
  })
})
