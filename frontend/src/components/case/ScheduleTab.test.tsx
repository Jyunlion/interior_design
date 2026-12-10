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
})
