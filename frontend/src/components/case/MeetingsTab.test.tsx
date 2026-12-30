import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, MeetingNote } from '../../api/types.ts'
import MeetingsTab from './MeetingsTab.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王先生', address: '台北市信義路 1 號', summary: { confirmedQuoteTotal: 500000 } } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('MeetingsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('writes a meeting note and sends it to the client', async () => {
    let notes: MeetingNote[] = []
    const requests: { method: string; url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const url = String(input)
        requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
        if (method === 'POST' && url.endsWith('/meetings')) {
          const body = JSON.parse(String(init?.body))
          const created: MeetingNote = { ...body, id: 1, caseId: 7, status: 'draft', createdAt: '', sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '' }
          notes = [created]
          return Promise.resolve(jsonResponse(created, 201))
        }
        if (method === 'POST' && url.endsWith('/send')) {
          notes = notes.map((note) => ({ ...note, status: 'sent', shareToken: 'tok' }))
          return Promise.resolve(jsonResponse(notes[0]))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/appointments') ? { appointments: [], progressToken: '' } : notes))
      }),
    )
    const onChanged = vi.fn()
    render(<MeetingsTab caseData={caseData} onChanged={onChanged} />, { wrapper: MemoryRouter })

    fireEvent.click(await screen.findByRole('button', { name: '新增會議紀錄' }))
    expect(screen.getByLabelText('參與者')).toHaveValue('王先生')
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('主題'), { target: { value: '廚房現場討論' } })
    fireEvent.change(screen.getByLabelText('決議事項'), { target: { value: '1. 廚房改 L 型' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    fireEvent.click(await screen.findByRole('button', { name: '傳給業主確認' }))
    expect(await screen.findByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('廚房現場討論的討論結果')))
    expect(onChanged).toHaveBeenCalledTimes(2)
    expect(requests.find((r) => r.method === 'POST' && r.url.endsWith('/meetings'))?.body).toEqual({
      heldOn: '2026-12-01',
      title: '廚房現場討論',
      attendees: '王先生',
      body: '1. 廚房改 L 型',
    })
  })

  it('offers a LINE reminder once a sent note has waited 3 days and counts it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const base: MeetingNote = {
      id: 1, caseId: 7, heldOn: '2026-12-10', title: '廚房現場討論', attendees: '王先生', body: '水槽靠窗', status: 'sent',
      createdAt: '', sentAt: '2026-12-12T02:00:00Z', confirmedAt: null, confirmedBy: '', shareToken: 'mtok',
    }
    let notes: MeetingNote[] = [base]
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          notes = notes.map((note) => (note.id === 1 ? { ...note, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 } : note))
          return Promise.resolve(jsonResponse(notes[0]))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/appointments') ? { appointments: [], progressToken: '' } : notes))
      }),
    )
    try {
      const onChanged = vi.fn()
      render(<MeetingsTab caseData={caseData} onChanged={onChanged} />, { wrapper: MemoryRouter })
      const reminder = await screen.findByRole('region', { name: '會議紀錄確認提醒' })
      expect(reminder).toHaveTextContent('1 份等業主確認等了 3 天')
      const link = screen.getByRole('link', { name: 'LINE 提醒業主' })
      const text = decodeURIComponent(link.getAttribute('href') ?? '')
      expect(text).toContain('王先生您好，之前傳給您 12/10（四）「廚房現場討論」的會議紀錄')
      expect(text).toContain('/s/mtok')
      fireEvent.click(link)
      expect(await screen.findByText('等業主確認 3 天・上次提醒 12/15・共 1 次')).toBeTruthy()
      expect(posts).toEqual(['/api/meetings/1/reminded'])
      expect(onChanged).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('leads with an unanswered question and stops nudging the client about that note', async () => {
    const note: MeetingNote = {
      id: 1, caseId: 7, heldOn: '2026-12-10', title: '廚房現場討論', attendees: '王先生', body: '水槽靠窗', status: 'sent',
      createdAt: '', sentAt: '2026-12-12T02:00:00Z', confirmedAt: null, confirmedBy: '', shareToken: 'mtok',
    }
    const question = { id: 5, caseId: 7, location: '廚房現場討論', description: '水槽不是靠牆嗎？', requester: '王太太', status: 'received', reply: '', changeOrderId: null, createdAt: '2026-12-13T02:00:00Z', resolvedAt: null, photoIds: [], sourceKind: 'meeting', sourceId: 1 }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/client-requests') ? [question] : String(input).endsWith('/appointments') ? { appointments: [], progressToken: '' } : [note]))))
    render(<MeetingsTab caseData={caseData} />, { wrapper: MemoryRouter })
    const asked = await screen.findByRole('region', { name: '業主確認前的提問' })
    expect(within(asked).getByText('水槽不是靠牆嗎？')).toBeInTheDocument()
    await screen.findByRole('heading', { name: '廚房現場討論' })
    expect(screen.queryByRole('region', { name: '會議紀錄確認提醒' })).toBeNull()
  })

  it('books and shows visits here before the quote is signed', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/appointments') ? { appointments: [], progressToken: '' } : []))))
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=visits&visit=meet']}>
        <MeetingsTab caseData={{ ...caseData, summary: { confirmedQuoteTotal: 0 } } as Case} />
      </MemoryRouter>,
    )
    const visits = await screen.findByRole('region', { name: '業主到場' })
    expect(within(visits).getByRole('button', { name: '見面' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('region', { name: '下次見面' })).toBeNull()
    expect(screen.getByRole('link', { name: '準備這次要談的' })).toBeVisible()
    await waitFor(() => expect(screen.getByText('還沒有會議紀錄')).toBeVisible())
  })

  it('makes saving the visit the one button at the bottom until it is saved, and then offers a meeting note again', async () => {
    const posted: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(String(input))
          return Promise.resolve(jsonResponse({ id: 1, caseId: 7, startsOn: '2099-01-02', startsAt: '', title: '見面', place: '', note: '', agreed: false, reply: null }, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/appointments') ? { appointments: [], progressToken: '' } : []))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=visits&visit=meet']}>
        <MeetingsTab caseData={{ ...caseData, summary: { confirmedQuoteTotal: 0 } } as Case} />
      </MemoryRouter>,
    )
    await screen.findByText('還沒有會議紀錄')
    const primary = () => [...document.querySelectorAll('.button--primary')].map(({ textContent }) => textContent)
    expect(primary()).toEqual(['加入行程'])
    expect(document.querySelector('.action-bar')).toHaveTextContent('取消加入行程')
    fireEvent.click(screen.getByRole('button', { name: '加入行程' }))
    await waitFor(() => expect(primary()).toEqual(['新增會議紀錄']))
    expect(posted).toEqual(['/api/cases/7/appointments'])

    fireEvent.click(screen.getByRole('button', { name: '新增會議紀錄' }))
    expect(primary()).toEqual(['儲存'])
  })

  it('starts with the next meeting and reminds of several notes in one message', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const note = (id: number, title: string): MeetingNote => ({
      id, caseId: 7, heldOn: '2026-12-10', title, attendees: '', body: '1. 客廳 地板：選定「橡木」\n\n下次再談\n- 窗簾', status: 'sent',
      createdAt: '', sentAt: '2026-12-10T02:00:00Z', confirmedAt: null, confirmedBy: '', shareToken: `tok${id}`,
    })
    const visit = { id: 1, startsOn: '2026-12-16', startsAt: '14:00', title: '選材', place: '磁磚行' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input)
        return Promise.resolve(jsonResponse(path.endsWith('/appointments') ? { appointments: [visit], progressToken: '' } : path.endsWith('/progress-link') ? { token: 'prog' } : [note(1, '廚房'), note(2, '浴室')]))
      }),
    )
    try {
      render(<MeetingsTab caseData={caseData} />, { wrapper: MemoryRouter })
      const next = screen.getByRole('region', { name: '下次見面' })
      expect(await within(next).findByText('明天 12/16（三） 14:00')).toBeInTheDocument()
      expect(within(next).getByRole('link', { name: '準備這次要談的' })).toHaveAttribute('href', '/cases/7/agenda')
      const entries = await screen.findAllByRole('listitem')
      expect(entries[0]).toHaveTextContent('客廳 地板：選定「橡木」')
      expect(entries[0]).not.toHaveTextContent('窗簾')
      fireEvent.click(screen.getByRole('button', { name: '看全文：廚房' }))
      expect(entries[0]).toHaveTextContent('窗簾')
      fireEvent.click(await screen.findByRole('button', { name: 'LINE 提醒業主' }))
      const text = decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
      expect(text).toContain('1. 確認會議紀錄：12/10（四） 廚房\n2. 確認會議紀錄：12/10（四） 浴室')
      expect(text).toMatch(/\/s\/prog$/)
    } finally {
      vi.useRealTimers()
    }
  })
})
