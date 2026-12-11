import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, Crew } from '../../api/types.ts'
import ScheduleTab from './ScheduleTab.tsx'

const caseData = { id: 7, name: '陳宅' } as Case
const crews: Crew[] = [{ name: '阿明', trade: '水電', phone: '0912-345-678', lastSeen: '2026-12-11' }]

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('ScheduleTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('fills trade and phone when a known crew is picked', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/crews') ? crews : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    const crewInput = screen.getByLabelText('師傅')
    await vi.waitFor(() => expect(document.querySelector(`#${CSS.escape(crewInput.getAttribute('list') ?? '')} option`)).toBeTruthy())

    fireEvent.change(crewInput, { target: { value: '阿明' } })
    expect((screen.getByLabelText('工種') as HTMLInputElement).value).toBe('水電')
    expect((screen.getByLabelText('師傅電話（選填）') as HTMLInputElement).value).toBe('0912-345-678')

    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '水電', crewName: '阿明', crewPhone: '0912-345-678' })
  })

  it('warns when the crew is already booked elsewhere on those days', async () => {
    const elsewhere = { id: 9, caseId: 2, caseName: '林辦公室', caseAddress: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-12-11', endsOn: '2026-12-13', note: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/schedule?from=')) {
          return Promise.resolve(jsonResponse([elsewhere]))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/crews') ? crews : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    fireEvent.change(screen.getByLabelText('進場日'), { target: { value: '2026-12-12' } })
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.change(screen.getByLabelText('師傅'), { target: { value: '阿明' } })
    expect((await screen.findByRole('status')).textContent).toContain('阿明這段時間也排在：林辦公室')
    fireEvent.change(screen.getByLabelText('師傅'), { target: { value: '阿華' } })
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('lets the designer take the dates a crew asked for', async () => {
    const reschedule = { requestedAt: '2026-12-09T10:00:00Z', by: '阿明', startsOn: '2026-12-18', endsOn: '2026-12-20', reason: '前一場延誤' }
    const pending = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2099-12-14', endsOn: '2099-12-16', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', photoIds: [], reschedule }
    const posted: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posted.push(url)
          return Promise.resolve(jsonResponse({ ...pending, reschedule: null }))
        }
        if (url.endsWith('/crews')) {
          return Promise.resolve(jsonResponse(crews))
        }
        return Promise.resolve(jsonResponse(posted.length > 0 ? [{ ...pending, reschedule: null }] : [pending]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    const request = await screen.findByRole('region', { name: '師傅要求改期' })
    expect(request).toHaveTextContent('12/18（五）～12/20（日）')
    expect(request).toHaveTextContent('原因：前一場延誤')
    expect(screen.getByRole('button', { name: '維持原日期' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改成師傅提的日期' }))
    await vi.waitFor(() => expect(posted).toEqual(['/api/schedule/4/reschedule/accept']))
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: '師傅要求改期' })).toBeNull())
  })
})

