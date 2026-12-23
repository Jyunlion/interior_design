import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, MeetingNote } from '../../api/types.ts'
import MeetingsTab from './MeetingsTab.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王先生' } as Case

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
        return Promise.resolve(jsonResponse(notes))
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
    let notes: MeetingNote[] = [base, { ...base, id: 2, title: '浴室討論', sentAt: '2026-12-13T02:00:00Z', shareToken: 'mtok2' }]
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          notes = notes.map((note) => (note.id === 1 ? { ...note, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 } : note))
          return Promise.resolve(jsonResponse(notes[0]))
        }
        return Promise.resolve(jsonResponse(notes))
      }),
    )
    try {
      const onChanged = vi.fn()
      render(<MeetingsTab caseData={caseData} onChanged={onChanged} />, { wrapper: MemoryRouter })
      const reminder = await screen.findByRole('region', { name: '會議紀錄確認提醒' })
      expect(screen.getAllByRole('region', { name: '會議紀錄確認提醒' })).toHaveLength(1)
      expect(reminder).toHaveTextContent('傳出 3 天，業主還沒確認')
      const link = screen.getByRole('link', { name: 'LINE 提醒業主' })
      const text = decodeURIComponent(link.getAttribute('href') ?? '')
      expect(text).toContain('王先生您好，之前傳給您 12/10（四）「廚房現場討論」的會議紀錄')
      expect(text).toContain('/s/mtok')
      fireEvent.click(link)
      expect(await screen.findByText('上次提醒 12/15・共 1 次')).toBeTruthy()
      expect(posts).toEqual(['/api/meetings/1/reminded'])
      expect(onChanged).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
