import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import UpcomingCrews from './UpcomingCrews.tsx'

function assignment(id: number, trade: string, startsOn: string, endsOn: string): CrewAssignment {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0 }
}

describe('UpcomingCrews', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('lists crews on site today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      expect(String(input)).toContain('from=2026-12-10&to=2026-12-10')
      const body = [{ ...assignment(1, '水電', '2026-12-09', '2026-12-11'), crewName: '阿明', crewPhone: '0912-345-678' }]
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '今天進場 1 組' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '撥打給阿明' })).toHaveAttribute('href', 'tel:0912345678')
    expect(screen.queryByRole('link', { name: /用 LINE 提醒/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '材料未到貨 ›' })).toHaveAttribute('href', '/materials')
  })

  it('flags a crew that asked to reschedule', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const reschedule = { requestedAt: '2026-12-09T10:00:00Z', by: '阿明', startsOn: '2026-12-15', endsOn: '2026-12-15', reason: '前一場延誤' }
    const body = [{ ...assignment(1, '水電', '2026-12-10', '2026-12-10'), reschedule }]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    expect(await screen.findByText('師傅要求改期，請到排程處理')).toBeInTheDocument()
  })

  it('fills agreed pay on a today row and offers a LINE confirmation with the crew link', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-16T02:00:00Z'))
    const row = { ...assignment(1, '水電', '2026-12-16', '2026-12-18'), crewName: '阿明' }
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const body = init?.method === 'PUT' ? { ...row, agreedPay: 65000, shareToken: 'crew-a' } : url.includes('/crew-last-pay') ? { last: null } : [row]
        if (init?.method === 'PUT') {
          bodies.push(String(init.body))
        }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '阿明：還沒講好工錢，填上' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '65000' } })
    fireEvent.click(screen.getByRole('button', { name: '存工錢' }))
    const line = await screen.findByRole('link', { name: 'LINE 給阿明確認工錢' })
    expect(bodies).toEqual(['{"agreedPay":65000}'])
    const text = new URL(line.getAttribute('href') ?? '').searchParams.get('text')
    expect(text).toBe(`阿明師傅您好，王宅 水電 12/16–12/18 工錢講好 NT$ 65,000，有問題再跟我說\n${window.location.origin}/s/crew-a`)
    fireEvent.click(line)
    expect(screen.getByRole('link', { name: 'LINE 給阿明確認工錢' })).toHaveTextContent('再傳一次')
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.queryByRole('status', { name: '阿明的工錢已存' })).toBeNull()
    expect(screen.queryByText('還沒講好工錢')).toBeNull()
  })

  it('does not mark today crews that already have agreed pay', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-16T02:00:00Z'))
    const body = [{ ...assignment(1, '水電', '2026-12-16', '2026-12-16'), agreedPay: 65000 }]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '今天進場 1 組' })).toBeInTheDocument()
    expect(screen.queryByText('還沒講好工錢')).toBeNull()
  })

  it('hides crews that finished before today and marks today\'s completion', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-23T02:00:00Z'))
    const body = [
      { ...assignment(1, '水電', '2026-12-21', '2026-12-28'), crewName: '阿明', doneAt: '2026-12-22T09:00:00Z' },
      { ...assignment(2, '木作', '2026-12-21', '2026-12-28'), crewName: '阿華', doneAt: '2026-12-23T01:00:00Z' },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '今天進場 1 組' })).toBeInTheDocument()
    expect(screen.queryByText(/阿明/)).not.toBeInTheDocument()
    expect(screen.getByText('已完工')).toBeInTheDocument()
  })

  it('leaves out crews whose case cannot work today and names those cases', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-25T02:00:00Z'))
    const holiday = [{ date: '2026-12-25', reason: '行憲紀念日' }]
    const lin = { ...assignment(2, '木作', '2026-12-21', '2026-12-28'), caseId: 2, caseName: '林宅', crewName: '阿華', offDays: holiday }
    const body = [{ ...assignment(1, '水電', '2026-12-21', '2026-12-28'), crewName: '阿明', offDays: [] }, lin]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
    const { unmount } = render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '今天進場 1 組' })).toBeInTheDocument()
    expect(screen.queryByText(/阿華/)).not.toBeInTheDocument()
    expect(screen.getByText('今天不能施工：林宅（行憲紀念日）')).toBeInTheDocument()
    unmount()

    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify([lin]), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <UpcomingCrews />
      </MemoryRouter>,
    )
    const offOnly = await screen.findByRole('region', { name: '今天不能施工的案件' })
    expect(offOnly).toHaveTextContent('今天不能施工：林宅（行憲紀念日）')
    expect(screen.queryByRole('heading', { name: /今天進場/ })).not.toBeInTheDocument()
  })
})
