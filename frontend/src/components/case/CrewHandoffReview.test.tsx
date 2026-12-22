import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../../api/types.ts'
import CrewHandoffReview from './CrewHandoffReview.tsx'

const assignment = {
  id: 4,
  trade: '水電',
  crewName: '阿水',
  doneAt: '2026-12-20T02:00:00Z',
  handoff: { note: '浴室牆面離地 30 公分有水管', photoIds: [11], hiddenAt: null },
} as unknown as CrewAssignment

function runNow(action: () => Promise<unknown>) {
  return action().then(() => true)
}

describe('CrewHandoffReview', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the handoff and hides it on request', async () => {
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    render(<CrewHandoffReview assignment={assignment} run={runNow} />)
    expect(screen.getByText('浴室牆面離地 30 公分有水管')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '水電交接照片' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '隱藏（資訊有誤）' }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/api/schedule/4/handoff-hidden')
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(String(init?.body))).toEqual({ hidden: true })
  })

  it('marks a hidden handoff and offers to show it again', () => {
    render(<CrewHandoffReview assignment={{ ...assignment, handoff: { ...assignment.handoff!, hiddenAt: '2026-12-20T02:00:00Z' } }} run={runNow} />)
    expect(screen.getByText('已隱藏，師傅看不到')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重新給下一個工種看' })).toBeInTheDocument()
  })

  it('renders nothing without a handoff', () => {
    const { container } = render(<CrewHandoffReview assignment={{ ...assignment, handoff: null }} run={runNow} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('waits for the finish report before showing handoff photos the crew is still choosing', () => {
    const { container } = render(<CrewHandoffReview assignment={{ ...assignment, doneAt: null, handoff: { note: '', photoIds: [12], hiddenAt: null } }} run={runNow} />)
    expect(container).toBeEmptyDOMElement()
  })
})
